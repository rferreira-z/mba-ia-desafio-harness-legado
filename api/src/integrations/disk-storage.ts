import fs from 'fs'
import path from 'path'

// Anexos em disco, na pasta da cópia (UPLOAD_DIR, vinda de api/src/config/).
export function createDiskStorage(dir: string) {
  return {
    async save(storedName: string, content: Uint8Array) {
      fs.mkdirSync(dir, { recursive: true })
      fs.writeFileSync(path.join(dir, storedName), content)
    },
    pathOf(storedName: string) {
      return path.join(dir, storedName)
    },
  }
}
