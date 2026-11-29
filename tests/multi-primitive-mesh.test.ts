import { Document, NodeIO } from "@gltf-transform/core"
import { expect, test } from "bun:test"
import { compareGlbs } from "../lib"

function appendBoxPrimitive(params: {
  doc: Document
  buffer: ReturnType<Document["createBuffer"]>
  bounds: [number, number, number, number, number, number]
  invert?: boolean
}) {
  const { doc, buffer, bounds, invert = false } = params
  const [x0, y0, z0, x1, y1, z1] = bounds
  const positions = new Float32Array([
    x0,
    y0,
    z0,
    x1,
    y0,
    z0,
    x1,
    y1,
    z0,
    x0,
    y1,
    z0,
    x0,
    y0,
    z1,
    x1,
    y0,
    z1,
    x1,
    y1,
    z1,
    x0,
    y1,
    z1,
  ])
  const indices = new Uint16Array([
    0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 2, 3, 7, 2, 7, 6, 1,
    2, 6, 1, 6, 5, 3, 0, 4, 3, 4, 7,
  ])
  if (invert) {
    for (let i = 0; i < indices.length; i += 3) {
      const tmp = indices[i + 1] ?? 0
      indices[i + 1] = indices[i + 2] ?? 0
      indices[i + 2] = tmp
    }
  }
  return doc
    .createPrimitive()
    .setAttribute(
      "POSITION",
      doc
        .createAccessor()
        .setBuffer(buffer)
        .setType("VEC3")
        .setArray(positions),
    )
    .setIndices(
      doc
        .createAccessor()
        .setBuffer(buffer)
        .setType("SCALAR")
        .setArray(indices),
    )
}

test("unions overlapping primitives within a single glTF Mesh without double-counting volume", async () => {
  const io = new NodeIO()

  const multiPrimDoc = new Document()
  const bufA = multiPrimDoc.createBuffer()
  const meshA = multiPrimDoc
    .createMesh("overlapping-primitives")
    .addPrimitive(
      appendBoxPrimitive({
        doc: multiPrimDoc,
        buffer: bufA,
        bounds: [0, 0, 0, 1, 1, 1],
      }),
    )
    .addPrimitive(
      appendBoxPrimitive({
        doc: multiPrimDoc,
        buffer: bufA,
        bounds: [0.5, 0, 0, 1.5, 1, 1],
      }),
    )
  multiPrimDoc.createScene().addChild(multiPrimDoc.createNode().setMesh(meshA))

  const singleBoxDoc = new Document()
  const bufB = singleBoxDoc.createBuffer()
  const meshB = singleBoxDoc.createMesh("merged-box").addPrimitive(
    appendBoxPrimitive({
      doc: singleBoxDoc,
      buffer: bufB,
      bounds: [0, 0, 0, 1.5, 1, 1],
    }),
  )
  singleBoxDoc.createScene().addChild(singleBoxDoc.createNode().setMesh(meshB))

  const [glbA, glbB] = await Promise.all([
    io.writeBinary(multiPrimDoc),
    io.writeBinary(singleBoxDoc),
  ])

  const result = await compareGlbs(glbA, glbB)
  expect(result.volumeA).toBeCloseTo(1.5, 6)
  expect(result.volumeB).toBeCloseTo(1.5, 6)
  expect(result.intersectionVolume).toBeCloseTo(1.5, 6)
  expect(result.unionVolume).toBeCloseTo(1.5, 6)
  expect(result.differenceVolume).toBeCloseTo(0, 6)
  expect(result.intersectionOverUnion).toBeCloseTo(1, 6)
})

test("rejects disconnected inverted shells inside a positive-net-volume mesh", async () => {
  const io = new NodeIO()
  const doc = new Document()
  const buf = doc.createBuffer()
  const mesh = doc
    .createMesh("escaped-inverted")
    .addPrimitive(
      appendBoxPrimitive({
        doc,
        buffer: buf,
        bounds: [0, 0, 0, 2, 2, 2],
        invert: false,
      }),
    )
    .addPrimitive(
      appendBoxPrimitive({
        doc,
        buffer: buf,
        bounds: [5, 5, 5, 6, 6, 6],
        invert: true,
      }),
    )
  doc.createScene().addChild(doc.createNode().setMesh(mesh))

  const glb = await io.writeBinary(doc)
  await expect(compareGlbs(glb, glb)).rejects.toThrow("outward-oriented solid")
})
