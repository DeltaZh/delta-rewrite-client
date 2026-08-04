import type { CommentSortMode, ContentCandidate, ContentSortMode } from '../../../shared/leads'

const CONTENT_SORT_LABELS: Record<ContentSortMode, string[]> = {
  general: ['综合', '综合推荐', '综合排序'],
  latest: ['最新', '最新发布', '时间'],
  hot: ['最热', '热门', '最热门'],
  most_liked: ['点赞最多', '最多点赞', '点赞'],
  most_commented: ['评论最多', '最多评论', '评论数']
}

const COMMENT_SORT_LABELS: Record<CommentSortMode, string[]> = {
  default: ['默认', '推荐'],
  latest: ['最新', '时间'],
  hot: ['最热', '热门', '热度']
}

/** 小红书搜索 URL 附加排序暗示参数（页面仍可能需点筛选）。 */
export function buildXiaohongshuSearchUrl(keyword: string, sort: ContentSortMode): string {
  const base = `https://www.xiaohongshu.com/search_result?keyword=${encodeURIComponent(keyword)}&source=web_search_result_notes`
  const sortMap: Partial<Record<ContentSortMode, string>> = {
    general: 'general',
    latest: 'time_descending',
    hot: 'popularity_descending',
    most_liked: 'popularity_descending',
    most_commented: 'comment_descending'
  }
  const sortValue = sortMap[sort]
  return sortValue ? `${base}&sort=${encodeURIComponent(sortValue)}` : base
}

/** 抖音搜索 URL。 */
export function buildDouyinSearchUrl(keyword: string, sort: ContentSortMode): string {
  const base = `https://www.douyin.com/search/${encodeURIComponent(keyword)}?type=general`
  if (sort === 'latest') return `${base}&sort_type=2`
  if (sort === 'hot' || sort === 'most_liked') return `${base}&sort_type=1`
  return base
}

export async function applyContentSortInPage(
  webContents: Electron.WebContents,
  sort: ContentSortMode
): Promise<void> {
  if (sort === 'general') return
  const labels = CONTENT_SORT_LABELS[sort]
  await webContents.executeJavaScript(`
    (async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const labels = ${JSON.stringify(labels)};
      const clickText = (texts) => {
        const nodes = Array.from(document.querySelectorAll('div, span, button, a, li'));
        for (const text of texts) {
          const hit = nodes.find((el) => {
            const t = (el.textContent || '').trim();
            return t === text || t.startsWith(text);
          });
          if (hit) {
            try { hit.click(); return true; } catch (_) {}
          }
        }
        return false;
      };
      // 先点开「筛选」类入口
      clickText(['筛选', '过滤', '排序']);
      await sleep(400);
      clickText(labels);
      await sleep(800);
    })()
  `)
}

export async function applyCommentSortInPage(
  webContents: Electron.WebContents,
  sort: CommentSortMode
): Promise<void> {
  if (sort === 'default') return
  const labels = COMMENT_SORT_LABELS[sort]
  await webContents.executeJavaScript(`
    (async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const labels = ${JSON.stringify(labels)};
      const nodes = Array.from(document.querySelectorAll('div, span, button, a, li'));
      for (const text of labels) {
        const hit = nodes.find((el) => {
          const t = (el.textContent || '').trim();
          return t === text || (t.length <= 6 && t.includes(text));
        });
        if (hit) {
          try { hit.click(); await sleep(700); return true; } catch (_) {}
        }
      }
      return false;
    })()
  `)
}

/** 有互动数据时，在客户端再排一次，弥补页面排序未生效。 */
export function sortContentCandidates(
  items: ContentCandidate[],
  sort: ContentSortMode
): ContentCandidate[] {
  if (sort === 'general' || items.length <= 1) return items
  const copy = items.slice()
  copy.sort((a, b) => {
    if (sort === 'latest') {
      return (b.publishedAt || '').localeCompare(a.publishedAt || '')
    }
    if (sort === 'most_commented') {
      return (b.commentCount ?? 0) - (a.commentCount ?? 0)
    }
    // hot / most_liked
    return (b.likeCount ?? 0) - (a.likeCount ?? 0)
  })
  return copy
}
