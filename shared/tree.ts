export type TreeEntry<F> =
  | { kind: "dir"; path: string; name: string; depth: number }
  | { kind: "file"; file: F; depth: number };

interface Node<F> {
  name: string;
  path: string;
  dirs: Map<string, Node<F>>;
  files: F[];
}

/**
 * Files grouped under their folders, folders first, with single-child folder chains collapsed
 * into one row (`src/components`), as GitHub's file tree does.
 */
export function fileTree<F extends { path: string }>(files: readonly F[]): TreeEntry<F>[] {
  const root: Node<F> = { name: "", path: "", dirs: new Map(), files: [] };
  for (const file of files) {
    const parts = file.path.split("/");
    let node = root;
    for (const part of parts.slice(0, -1)) {
      let next = node.dirs.get(part);
      if (!next) {
        next = { name: part, path: node.path ? `${node.path}/${part}` : part, dirs: new Map(), files: [] };
        node.dirs.set(part, next);
      }
      node = next;
    }
    node.files.push(file);
  }
  const out: TreeEntry<F>[] = [];
  const walk = (node: Node<F>, depth: number) => {
    for (const dir of [...node.dirs.values()].sort((a, b) => a.name.localeCompare(b.name))) {
      let name = dir.name;
      let n = dir;
      while (n.files.length === 0 && n.dirs.size === 1) {
        n = n.dirs.values().next().value!;
        name += `/${n.name}`;
      }
      out.push({ kind: "dir", path: n.path, name, depth });
      walk(n, depth + 1);
    }
    for (const file of [...node.files].sort((a, b) => a.path.localeCompare(b.path))) out.push({ kind: "file", file, depth });
  };
  walk(root, 0);
  return out;
}
