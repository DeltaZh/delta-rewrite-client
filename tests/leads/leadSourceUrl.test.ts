import { describe, expect, it } from 'vitest'
import { buildLeadSourceUrl } from '../../src/shared/leadSourceUrl'

describe('buildLeadSourceUrl', () => {
  it('小红书评论附带 commentId', () => {
    const url = buildLeadSourceUrl({
      platform: 'xiaohongshu',
      sourceType: 'comment',
      contentId: 'note12345678',
      contentUrl: 'https://www.xiaohongshu.com/explore/note12345678?xsec_token=abc',
      commentId: 'cmt99'
    })
    expect(url).toContain('commentId=cmt99')
    expect(url).toContain('comment_id=cmt99')
    expect(url).toContain('xsec_token=abc')
  })

  it('抖音笔记打开视频页，评论带 cid', () => {
    const note = buildLeadSourceUrl({
      platform: 'douyin',
      sourceType: 'note',
      contentId: 'aweme1',
      contentUrl: 'https://www.douyin.com/video/aweme1'
    })
    expect(note).toContain('/video/aweme1')
    expect(note).not.toContain('cid=')

    const comment = buildLeadSourceUrl({
      platform: 'douyin',
      sourceType: 'comment',
      contentId: 'aweme1',
      contentUrl: 'https://www.douyin.com/video/aweme1',
      commentId: 'cid88'
    })
    expect(comment).toContain('cid=cid88')
    expect(comment).toContain('comment_id=cid88')
    expect(comment).toContain('insert_ids=cid88')
  })
})
