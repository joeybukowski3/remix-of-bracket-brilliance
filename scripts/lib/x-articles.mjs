/**
 * Publishes a long X Article (title, header picture, formatted text, pictures inside).
 * Collaborators are injected so tests never touch X or git.
 *
 * An article is listed in the day's queue file (nfl-x-queue.mjs) as
 *   "articles": [{ "id": 1, "at": "2027-01-01T08:00-05:00", "until": "2027-01-01T11:45-05:00", "dir": "nfl-x-queue/articles/iowa-nd" }]
 * and `dir` holds article.json plus its PNG files:
 *   { "title": "...", "cover": "cover.png", "blocks": [
 *       { "type": "unstyled", "text": "Some bold text", "bold": [[5, 4]], "links": [[0, 4, "https://..."]] },
 *       { "image": "inside-1.png" } ] }
 *
 * One try per id: any saved receipt blocks that id, because each try pays for the picture
 * uploads again. To retry a failed article, queue it under a new id.
 * X API: https://docs.x.com/x-api/articles/introduction
 */
import { etDate } from "./nfl-x-daily-posts.mjs";
import { verifyExpectedXAccount } from "./mlb-x-post-client.mjs";

export const ARTICLE_SLOTS = Object.freeze([1, 2, 3, 4, 5, 6].map((id) => `x-article-${id}`));
const TEXT_BLOCKS = new Set(["unstyled", "header-one", "header-two", "unordered-list-item", "ordered-list-item", "blockquote"]);
const FILE_NAME = /^[a-z0-9-]+\.png$/;
const media = (media_id) => ({ media_category: "tweet_image", media_id });

/** Throws on anything wrong, so a bad file publishes nothing. */
export function validateArticles(articles, date) {
  const seen = new Set();
  for (const item of articles) {
    const fail = (why) => { throw new Error(`Queued article ${item?.id}: ${why}`); };
    if (!ARTICLE_SLOTS.includes(`x-article-${item?.id}`) || seen.has(item.id)) fail("id must be 1 to 6 and used once.");
    seen.add(item.id);
    const at = Date.parse(item.at);
    if (!/[+-]\d\d:\d\d$/.test(item.at) || !Number.isFinite(at) || etDate(at) !== date) fail(`"at" must be on ${date} and include the UTC offset.`);
    if (!(Date.parse(item.until) > at)) fail('"until" must be after "at".');
    if (!/^nfl-x-queue\/articles\/[a-z0-9-]+$/.test(item.dir ?? "")) fail("dir must be a folder in nfl-x-queue/articles.");
  }
  return [...articles].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

/** Every picture the article needs, header first. Throws if the article is malformed. */
export function articlePictures(article) {
  if (!article?.title?.trim() || !article.blocks?.length) throw new Error("The article needs a title and blocks.");
  for (const block of article.blocks) {
    if (block.image) continue;
    if (!TEXT_BLOCKS.has(block.type) || !block.text?.trim()) throw new Error(`Bad article block: ${JSON.stringify(block).slice(0, 80)}`);
    for (const [offset, length] of [...(block.bold ?? []), ...(block.links ?? [])]) {
      if (!(offset >= 0 && length > 0 && offset + length <= block.text.length)) throw new Error(`Bad bold or link range in: ${block.text.slice(0, 60)}`);
    }
  }
  const names = [article.cover, ...article.blocks.map((block) => block.image)].filter(Boolean);
  for (const name of names) if (!FILE_NAME.test(name)) throw new Error(`Bad picture name: ${name}`);
  return [...new Set(names)];
}

/** The request body for X. `mediaIds` maps a picture's file name to its uploaded media ID. */
export function articleRequest(article, mediaIds) {
  const entities = [];
  const addEntity = (type, mutability, data) => entities.push({ key: String(entities.length), value: { type, mutability, data } }) - 1;
  const blocks = article.blocks.map((block) => {
    if (block.image) {
      const key = addEntity("image", "immutable", { media_items: [media(mediaIds[block.image])] });
      return { type: "atomic", text: " ", entity_ranges: [{ key, offset: 0, length: 1 }] };
    }
    const out = { type: block.type, text: block.text };
    if (block.bold?.length) out.inline_style_ranges = block.bold.map(([offset, length]) => ({ offset, length, style: "bold" }));
    if (block.links?.length) out.entity_ranges = block.links.map(([offset, length, url]) => ({ key: addEntity("link", "mutable", { url }), offset, length }));
    return out;
  });
  return { title: article.title, content_state: { blocks, entities }, ...(article.cover ? { cover_media: media(mediaIds[article.cover]) } : {}) };
}

/** Publishes at most one due article. `readFile(path)` returns a Buffer from the queue branch. */
export async function publishNextArticle({ articles, now, live, store, readFile, createClient, expectedUsername, log = () => {} }) {
  const slateDate = etDate(now);
  const queued = validateArticles(articles, slateDate);
  const synced = store.sync();
  if (live && !synced?.syncedRemote) throw new Error("Could not read earlier receipts, so no article was published.");
  const due = queued.find((item) => now >= Date.parse(item.at) && now < Date.parse(item.until) && !store.readCanonicalReceipt({ slateDate, product: `x-article-${item.id}` }));
  if (!due) return { outcome: "NOTHING_DUE" };

  const slot = `x-article-${due.id}`;
  const article = JSON.parse(readFile(`${due.dir}/article.json`).toString("utf8"));
  const pictures = articlePictures(article).map((name) => [name, readFile(`${due.dir}/${name}`)]);
  if (!live) return { outcome: "DRY_RUN", slot, title: article.title, pictures: pictures.length, request: articleRequest(article, Object.fromEntries(pictures.map(([name]) => [name, name]))) };

  const client = createClient();
  const account = await verifyExpectedXAccount({ client, expectedUsername, log });
  if (!account.ok) throw new Error(`X account check failed: ${account.reason}`);

  const write = (fields) => store.writeCanonicalReceipt({ slateDate, product: slot, receipt: { product: slot, slateDate, kind: "article", title: article.title, ...fields } });
  if (!write({ status: "posting", claimedAt: new Date(now).toISOString() }).pushed) throw new Error(`Could not record the ${slot} claim, so nothing was published.`);

  const why = (error) => `${error?.message ?? error} ${JSON.stringify(error?.data ?? {})}`.slice(0, 500);
  let draftId;
  try {
    const mediaIds = {};
    for (const [name, data] of pictures) mediaIds[name] = String(await client.v1.uploadMedia(data, { mimeType: "image/png" }));
    draftId = String((await client.v2.post("articles/draft", articleRequest(article, mediaIds)))?.data?.id ?? "");
    if (!draftId) throw new Error("X did not return a draft ID.");
  } catch (error) {
    // Nothing is public until the publish call below.
    write({ status: "failed", reason: why(error) });
    throw new Error(`${slot} was not published: ${why(error)}`);
  }

  let postId;
  try {
    postId = String((await client.v2.post(`articles/${draftId}/publish`))?.data?.post_id ?? "");
    if (!postId) throw new Error("X did not return a post ID.");
  } catch (error) {
    // A 4xx is a definite "not published"; anything else might have gone through.
    if (error?.code >= 400 && error.code < 500) write({ status: "failed", draftId, reason: why(error) });
    throw new Error(`${slot} publish step failed: ${why(error)}`);
  }
  if (!write({ status: "posted", draftId, postId, postedAt: new Date(now).toISOString() }).pushed) log("Published, but the final receipt was not saved. The earlier claim still blocks a duplicate.");
  return { outcome: "POSTED", slot, title: article.title, postId };
}
