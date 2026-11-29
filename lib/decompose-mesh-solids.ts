import type { Manifold, ManifoldToplevel, Mesh } from "manifold-3d"

export function decomposeMeshSolids(params: {
  meshData: Mesh
  m: ManifoldToplevel
}): Manifold[] {
  const { meshData, m } = params
  const rawSolid = new m.Manifold(meshData)
  if (rawSolid.status() !== "NoError" || rawSolid.volume() <= 0) {
    const status = rawSolid.status()
    rawSolid.delete()
    throw new Error(`Mesh must be a closed, outward-oriented solid (${status})`)
  }
  const parts = rawSolid.decompose()
  rawSolid.delete()
  if (parts.length === 1) {
    const only = parts[0]
    return only ? [only] : []
  }

  const positiveShells: Manifold[] = []
  const voidShells: Manifold[] = []
  try {
    for (const part of parts) {
      if (part.volume() > 0) {
        positiveShells.push(part)
      } else {
        const partMesh = part.getMesh()
        part.delete()
        const flippedTris = new Uint32Array(partMesh.triVerts)
        for (let i = 0; i < flippedTris.length; i += 3) {
          const swapped = flippedTris[i + 1] ?? 0
          flippedTris[i + 1] = flippedTris[i + 2] ?? 0
          flippedTris[i + 2] = swapped
        }
        const flippedBuilder = new m.Mesh({
          numProp: partMesh.numProp,
          vertProperties: new Float32Array(partMesh.vertProperties),
          triVerts: flippedTris,
        })
        flippedBuilder.merge()
        voidShells.push(new m.Manifold(flippedBuilder))
      }
    }
    if (!positiveShells.length) {
      throw new Error("Mesh must be a closed, outward-oriented solid (NoError)")
    }
    if (!voidShells.length) {
      const result = [...positiveShells]
      positiveShells.length = 0
      return result
    }
    const positiveUnion = m.Manifold.union(positiveShells)
    const voidUnion = m.Manifold.union(voidShells)
    const escapedVoid = voidUnion.subtract(positiveUnion)
    const escapedVolume = escapedVoid.volume()
    escapedVoid.delete()
    if (escapedVolume > 1e-6) {
      positiveUnion.delete()
      voidUnion.delete()
      throw new Error("Mesh must be a closed, outward-oriented solid (NoError)")
    }
    const resolvedSolid = positiveUnion.subtract(voidUnion)
    positiveUnion.delete()
    voidUnion.delete()
    return [resolvedSolid]
  } finally {
    for (const shell of positiveShells) shell.delete()
    for (const shell of voidShells) shell.delete()
  }
}
