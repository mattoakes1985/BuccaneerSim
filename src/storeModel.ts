import { Color3, DynamicTexture, Mesh, MeshBuilder, StandardMaterial, Texture, Vector2, Vector3, type Scene } from "@babylonjs/core";

// One wrapped paint sheet for every store. The last strip is reserved for the fins.
function storePaint(scene: Scene) {
  const paint = new StandardMaterial("store-enamel", scene);
  paint.specularColor.setAll(.115);
  paint.specularPower = 32;
  paint.backFaceCulling = false;
  paint.twoSidedLighting = true;
  // Stores take their light from the scene, including while falling clear of the aircraft.
  paint.emissiveColor = Color3.Black();
  const texture = new DynamicTexture("store-stencil", {width: 1024, height: 512}, scene, true);
  texture.wrapU = Texture.CLAMP_ADDRESSMODE;
  const c = texture.getContext() as CanvasRenderingContext2D;
  const band = (x: number, width: number, colour: string) => {
    c.fillStyle = colour;
    c.fillRect(x, 0, width, 512);
  };
  band(0, 1024, "#606a40");
  band(0, 21, "#252b24");
  band(21, 148, "#4c573b");
  band(158, 17, "#91917c");
  band(235, 15, "#41482f");
  band(711, 31, "#e6b63c");
  band(935, 9, "#91896b");
  band(944, 16, "#31362b");
  for (const x of [20, 148, 175, 236, 250, 700, 750, 932]) {
    band(x, 4, "#292e21");
    band(x + 4, 2, "#95936e");
  }
  for (let y = 0; y < 512; y += 32) {
    c.fillStyle = "#b1af92";
    c.fillRect(163, y, 6, 5);
    c.fillStyle = "#2e3521";
    c.fillRect(257, y, 5, 5);
  }
  for (const y of [0, 128, 256, 384]) {
    c.save();
    // The bay door turns the underside towards the camera.
    if (y % 256 === 128) {
      c.translate(0, 2*y + 128);
      c.scale(1, -1);
    }
    c.fillStyle = "#333b2a";
    c.fillRect(252, y, 445, 2);
    c.fillStyle = "#c8c799";
    c.font = "bold 29px monospace";
    c.fillText("1000 LB", 495, y + 66);
    c.font = "bold 15px monospace";
    c.fillText("LOT  04    76", 497, y + 88);
    c.fillRect(347, y + 49, 48, 4);
    c.fillRect(347, y + 59, 31, 4);
    c.restore();
  }
  texture.update();
  paint.diffuseTexture = texture;
  return paint;
}

export function createBomb(scene: Scene) {
  // Longitudinal section in model space. Keep the original nose and tail limits.
  const section = [
    [-1.77, 0], [-1.77, .11], [-1.83, .13], [-1.83, .16], [-1.74, .17],
    [-1.29, .17], [-1.26, .19], [-1.16, .19], [-.92, .295], [-.85, .31],
    [.96, .31], [1.2, .301], [1.41, .27], [1.59, .212], [1.74, .132],
    [1.8, .071], [1.83, .068], [1.83, 0],
  ];
  const uvs: Vector2[] = [];
  const pathArray = Array.from({ length: 25 }, (_, i) => {
    const angle = 2 * Math.PI * i / 24;
    return section.map(([z, r]) => {
      uvs.push(new Vector2((z + 1.83) / 3.66 * .9375, i / 24));
      return new Vector3(Math.cos(angle) * r, Math.sin(angle) * r, z);
    });
  });
  const body = MeshBuilder.CreateRibbon("store-shell", { pathArray, uvs }, scene);
  const parts = [body];
  for (let i = 0; i < 4; i++) {
    // Swept fins lie diagonally, inside the rotating bay's original envelope.
    const angle = Math.PI * (.25 + i * .5);
    const fin = MeshBuilder.CreateBox("store-fin", { size: 1 }, scene);
    // Retain separate edge normals so the flat faces catch a single highlight.
    const vertices = fin.getVerticesData("position")!;
    for (let j = 0; j < vertices.length; j += 3) {
      const outer = vertices[j + 1] > 0;
      vertices[j] *= .036;
      vertices[j + 1] = outer ? .43 : .15;
      vertices[j + 2] = vertices[j + 2] > 0 ? (outer ? -1.43 : -1.05) : (outer ? -1.89 : -1.8);
    }
    fin.setVerticesData("position", vertices);
    fin.setVerticesData("uv", Array.from({length: fin.getTotalVertices()}, () => [.975, .5]).flat());
    fin.rotation.z = angle;
    parts.push(fin);
  }
  const model = Mesh.MergeMeshes(parts)!;
  model.name = "released-store";
  model.material = storePaint(scene);
  model.isPickable = false;
  model.setEnabled(false);
  return model;
}
