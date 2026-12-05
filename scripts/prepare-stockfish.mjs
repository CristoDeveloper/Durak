import { copyFile, mkdir, readdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

const packageDir = path.resolve('node_modules/stockfish')
const target = path.resolve('public/chess-engine')
const files = ['stockfish-19-lite-single.js', 'stockfish-19-lite-single.wasm']
const root = await readdir(packageDir)
const license = root.find(name => /^(copying|license)(\.txt|\.md)?$/i.test(name))
if (!license) throw new Error('Stockfish GPL license is missing')
const candidates = ['bin', 'src', '.']
let assetDir
for (const candidate of candidates) {
  const dir = path.join(packageDir, candidate)
  const contents = await readdir(dir).catch(() => [])
  if (files.every(name => contents.includes(name))) {
    assetDir = dir
    break
  }
}
if (!assetDir) throw new Error('Stockfish 19 single-threaded assets are missing')
await mkdir(target, { recursive: true })
await Promise.all([
  ...files.map(name => copyFile(path.join(assetDir, name), path.join(target, name))),
  copyFile(path.join(packageDir, license), path.join(target, 'LICENSE.txt')),
  writeFile(path.join(target, 'SOURCE.txt'), 'Stockfish.js v19.0.1 (GPLv3)\nSource and build instructions: https://github.com/nmrugg/stockfish.js/tree/v19.0.1\n'),
])
