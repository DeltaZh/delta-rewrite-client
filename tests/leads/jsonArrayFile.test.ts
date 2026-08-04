import fs from 'fs'
import os from 'os'
import path from 'path'
import { afterEach, describe, expect, it } from 'vitest'
import { readJsonArray } from '../../src/main/leads/jsonArrayFile'

const tempDirs: string[] = []

function createTempFile(content: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'delta-json-array-'))
  tempDirs.push(dir)
  const filePath = path.join(dir, 'items.json')
  fs.writeFileSync(filePath, content, 'utf8')
  return filePath
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

describe('readJsonArray', () => {
  it('文件不存在时返回空数组', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'delta-json-array-'))
    tempDirs.push(dir)

    expect(readJsonArray(path.join(dir, 'missing.json'))).toEqual([])
  })

  it('损坏文件会保留副本并抛出中文错误', () => {
    const filePath = createTempFile('{invalid json')

    expect(() => readJsonArray(filePath)).toThrow('线索数据文件损坏')
    expect(
      fs.readdirSync(path.dirname(filePath)).some((name) =>
        /^items\.json\.corrupt-\d+$/.test(name)
      )
    ).toBe(true)
    expect(fs.readFileSync(filePath, 'utf8')).toBe('{invalid json')
  })
})
