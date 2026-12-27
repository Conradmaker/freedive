/** After `next build`: the app's pictures once more, smaller, for phones and ordinary screens. src/lib/picture.ts asks for them. */
import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import sharp from 'sharp'
import { SMALL, small } from '../src/lib/picture.ts'

const APP = join(import.meta.dirname, '../out/app')
const pictures = (await readdir(APP, { recursive: true })).filter((name) => name.endsWith('.webp') && !name.endsWith(`-${SMALL}.webp`))
await Promise.all(pictures.map((name) => sharp(join(APP, name)).resize(SMALL).webp({ quality: 80 }).toFile(join(APP, small(name)))))
console.log(`${pictures.length} pictures made smaller`)
