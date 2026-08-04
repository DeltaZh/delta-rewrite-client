import type { CrawlTask } from '../../shared/leads'
import { readJsonArray, writeJsonArray } from './jsonArrayFile'
import { crawlTasksFile } from './leadPaths'

export function listCrawlTasks(): CrawlTask[] {
  return readJsonArray<CrawlTask>(crawlTasksFile()).sort((a, b) =>
    b.updatedAt.localeCompare(a.updatedAt)
  )
}

export function getCrawlTask(id: string): CrawlTask | null {
  return readJsonArray<CrawlTask>(crawlTasksFile()).find((task) => task.id === id) ?? null
}

export function saveCrawlTask(task: CrawlTask): CrawlTask {
  const all = readJsonArray<CrawlTask>(crawlTasksFile())
  const nextTask: CrawlTask = {
    ...task,
    updatedAt: new Date().toISOString()
  }
  const index = all.findIndex((item) => item.id === task.id)
  const next =
    index < 0
      ? [...all, nextTask]
      : all.map((item, i) => (i === index ? nextTask : item))
  writeJsonArray(crawlTasksFile(), next)
  return nextTask
}

export function deleteCrawlTask(id: string): void {
  const all = readJsonArray<CrawlTask>(crawlTasksFile())
  writeJsonArray(
    crawlTasksFile(),
    all.filter((task) => task.id !== id)
  )
}
