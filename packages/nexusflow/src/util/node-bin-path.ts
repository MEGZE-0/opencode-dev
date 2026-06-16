import { existsSync } from "node:fs"
import path from "node:path"

export function withLocalNodeBin(cwd: string, env: Record<string, string> = {}) {
  const bins = localNodeBinPaths(cwd)
  if (bins.length === 0) return env

  const current = env.PATH ?? env.Path ?? process.env.PATH ?? process.env.Path ?? ""
  const next = unique([...bins, ...current.split(path.delimiter).filter(Boolean)]).join(path.delimiter)
  if (process.platform === "win32") return { ...env, PATH: next, Path: next }
  return { ...env, PATH: next }
}

function localNodeBinPaths(cwd: string) {
  const paths: string[] = []
  let current = path.resolve(cwd)
  while (true) {
    const bin = path.join(current, "node_modules", ".bin")
    if (existsSync(bin)) paths.push(bin)

    const parent = path.dirname(current)
    if (parent === current) return paths
    current = parent
  }
}

function unique(values: string[]) {
  return values.filter((value, index) => values.findIndex((item) => item.toLowerCase() === value.toLowerCase()) === index)
}
