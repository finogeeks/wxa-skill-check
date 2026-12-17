const norm = (p: string) => p.replace(/\\/g, '/').replace(/\/$/, '');

export interface SubPackageEntry {
  root: string;
  independent?: boolean;
  pages?: string[];
}

/** Subpackage whose root equals or strictly contains `skillPath`. */
export function findContainingSubpackage(
  skillPath: string,
  subPackages: SubPackageEntry[] | undefined,
): SubPackageEntry | undefined {
  const spath = norm(skillPath);
  let best: SubPackageEntry | undefined;
  let bestLen = -1;
  for (const sp of subPackages ?? []) {
    const root = norm(String(sp.root));
    if (spath === root || spath.startsWith(`${root}/`)) {
      if (root.length > bestLen) {
        best = sp;
        bestLen = root.length;
      }
    }
  }
  return best;
}

export function normalizedSubpackageRoot(
  skillPath: string,
  subPackages: SubPackageEntry[] | undefined,
): string | undefined {
  const sp = findContainingSubpackage(skillPath, subPackages);
  return sp ? norm(String(sp.root)) : undefined;
}

/** Other registered skills under the same subpackage root (excluding `skillPath`). */
export function siblingSkillPaths(
  skillPath: string,
  allSkillPaths: string[],
  subPackages: SubPackageEntry[] | undefined,
): string[] {
  const root = normalizedSubpackageRoot(skillPath, subPackages);
  if (!root) return [];
  const spath = norm(skillPath);
  return allSkillPaths
    .map(norm)
    .filter((p) => p !== spath && (p === root || p.startsWith(`${root}/`)));
}