import * as THREE from 'three';

const COMPONENTS = {
  5121: { Type: Uint8Array, bytes: 1 },
  5123: { Type: Uint16Array, bytes: 2 },
  5125: { Type: Uint32Array, bytes: 4 },
  5126: { Type: Float32Array, bytes: 4 }
};
const ITEM_SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

function readGlb(buffer) {
  const view = new DataView(buffer);
  if (view.getUint32(0, true) !== 0x46546c67 || view.getUint32(4, true) !== 2) {
    throw new Error('El archivo no es un GLB 2.0 válido.');
  }

  let json = null;
  let binary = null;
  for (let offset = 12; offset < buffer.byteLength;) {
    const length = view.getUint32(offset, true);
    const type = view.getUint32(offset + 4, true);
    const start = offset + 8;
    if (type === 0x4e4f534a) {
      json = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, start, length)).replace(/\0+$/, '').trim());
    } else if (type === 0x004e4942) {
      binary = buffer.slice(start, start + length);
    }
    offset = start + length;
  }
  if (!json || !binary) throw new Error('El GLB no contiene sus datos de escena completos.');
  return { json, binary };
}

function makeAttribute(gltf, binary, accessorIndex) {
  const accessor = gltf.accessors[accessorIndex];
  const info = COMPONENTS[accessor.componentType];
  const view = gltf.bufferViews[accessor.bufferView];
  const itemSize = ITEM_SIZE[accessor.type];
  const byteOffset = (view.byteOffset || 0) + (accessor.byteOffset || 0);
  const byteStride = view.byteStride || info.bytes * itemSize;
  const count = accessor.count;
  let values;

  if (byteStride === info.bytes * itemSize) {
    values = new info.Type(binary, byteOffset, count * itemSize);
  } else {
    values = new info.Type(count * itemSize);
    const data = new DataView(binary);
    for (let row = 0; row < count; row += 1) {
      for (let col = 0; col < itemSize; col += 1) {
        const at = byteOffset + row * byteStride + col * info.bytes;
        const value = accessor.componentType === 5126 ? data.getFloat32(at, true)
          : accessor.componentType === 5123 ? data.getUint16(at, true)
            : accessor.componentType === 5121 ? data.getUint8(at)
              : data.getUint32(at, true);
        values[row * itemSize + col] = value;
      }
    }
  }

  return new THREE.BufferAttribute(values, itemSize, Boolean(accessor.normalized));
}

async function makeTexture(gltf, binary, textureIndex, colorTexture = false) {
  const textureInfo = gltf.textures?.[textureIndex];
  const imageInfo = textureInfo && gltf.images?.[textureInfo.source];
  if (!imageInfo?.bufferView) return null;

  const bufferView = gltf.bufferViews[imageInfo.bufferView];
  const bytes = binary.slice(bufferView.byteOffset || 0, (bufferView.byteOffset || 0) + bufferView.byteLength);
  const blob = new Blob([bytes], { type: imageInfo.mimeType || 'image/png' });
  const url = URL.createObjectURL(blob);
  try {
    const texture = await new Promise((resolve, reject) => {
      new THREE.TextureLoader().load(url, resolve, undefined, reject);
    });
    texture.flipY = false;
    texture.colorSpace = colorTexture ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    texture.needsUpdate = true;
    const sampler = gltf.samplers?.[textureInfo.sampler] || {};
    if (sampler.wrapS === 33071) texture.wrapS = THREE.ClampToEdgeWrapping;
    if (sampler.wrapT === 33071) texture.wrapT = THREE.ClampToEdgeWrapping;
    return texture;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function applyNodeTransform(object, node) {
  if (node.matrix) {
    object.matrix.fromArray(node.matrix);
    object.matrix.decompose(object.position, object.quaternion, object.scale);
  } else {
    if (node.translation) object.position.fromArray(node.translation);
    if (node.rotation) object.quaternion.fromArray(node.rotation);
    if (node.scale) object.scale.fromArray(node.scale);
  }
}

export async function loadRiggedGlb(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`No se pudo cargar el modelo (${response.status}).`);
  const { json, binary } = readGlb(await response.arrayBuffer());
  const root = new THREE.Group();
  root.name = 'Beach volleyball player';

  const materialCache = await Promise.all((json.materials || []).map(async (source) => {
    const pbr = source.pbrMetallicRoughness || {};
    const [map, normalMap, packedMap] = await Promise.all([
      pbr.baseColorTexture ? makeTexture(json, binary, pbr.baseColorTexture.index, true) : null,
      source.normalTexture ? makeTexture(json, binary, source.normalTexture.index) : null,
      pbr.metallicRoughnessTexture ? makeTexture(json, binary, pbr.metallicRoughnessTexture.index) : null
    ]);
    const material = new THREE.MeshStandardMaterial({
      name: source.name || 'GLB material',
      color: pbr.baseColorFactor ? new THREE.Color(...pbr.baseColorFactor.slice(0, 3)) : 0xffffff,
      opacity: pbr.baseColorFactor?.[3] ?? 1,
      transparent: (pbr.baseColorFactor?.[3] ?? 1) < 1 || source.alphaMode === 'BLEND',
      roughness: pbr.roughnessFactor ?? 0.82,
      metalness: pbr.metallicFactor ?? 0,
      map,
      normalMap,
      roughnessMap: packedMap,
      metalnessMap: packedMap,
      side: source.doubleSided ? THREE.DoubleSide : THREE.FrontSide
    });
    return material;
  }));

  const meshCache = (json.meshes || []).map((meshData) => (meshData.primitives || []).map((primitive) => {
      if (primitive.mode !== undefined && primitive.mode !== 4) return null;
      const geometry = new THREE.BufferGeometry();
      for (const [key, accessorIndex] of Object.entries(primitive.attributes || {})) {
        const attributeName = key === 'POSITION' ? 'position'
          : key === 'NORMAL' ? 'normal'
            : key === 'TEXCOORD_0' ? 'uv'
              : key === 'COLOR_0' ? 'color'
                : key === 'JOINTS_0' ? 'skinIndex'
                  : key === 'WEIGHTS_0' ? 'skinWeight' : null;
        if (attributeName) geometry.setAttribute(attributeName, makeAttribute(json, binary, accessorIndex));
      }
      if (primitive.indices !== undefined) geometry.setIndex(makeAttribute(json, binary, primitive.indices));
      if (!geometry.getAttribute('normal')) geometry.computeVertexNormals();
      geometry.computeBoundingSphere();
      const material = materialCache[primitive.material] || new THREE.MeshStandardMaterial({ color: 0xcbd5e1 });
      return { geometry, material, name: meshData.name || 'GLB mesh' };
    }).filter(Boolean));

  const jointNodeIndices = new Set((json.skins || []).flatMap((skin) => skin.joints || []));
  const skinnedInstances = [];
  const nodeCache = [];
  const buildNode = (index) => {
    const source = json.nodes[index];
    const primitives = source.mesh === undefined ? [] : meshCache[source.mesh] || [];
    let node;
    if (primitives.length === 1) {
      const { geometry, material, name } = primitives[0];
      node = source.skin !== undefined
        ? new THREE.SkinnedMesh(geometry, material)
        : new THREE.Mesh(geometry, material);
      node.name = source.name || name;
      node.castShadow = true;
      node.receiveShadow = true;
      if (source.skin !== undefined) skinnedInstances.push({ mesh: node, skinIndex: source.skin });
    } else {
      node = jointNodeIndices.has(index) ? new THREE.Bone() : new THREE.Group();
      node.name = source.name || `GLB node ${index}`;
      for (const { geometry, material, name } of primitives) {
        const mesh = source.skin !== undefined
          ? new THREE.SkinnedMesh(geometry, material)
          : new THREE.Mesh(geometry, material);
        mesh.name = name;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        node.add(mesh);
        if (source.skin !== undefined) {
          skinnedInstances.push({ mesh, skinIndex: source.skin });
        }
      }
    }
    applyNodeTransform(node, source);
    (source.children || []).forEach((childIndex) => node.add(buildNode(childIndex)));
    nodeCache[index] = node;
    return node;
  };

  const sceneData = json.scenes?.[json.scene || 0];
  (sceneData?.nodes || []).forEach((nodeIndex) => root.add(buildNode(nodeIndex)));
  root.updateMatrixWorld(true);

  for (const { mesh, skinIndex } of skinnedInstances) {
    const skin = json.skins?.[skinIndex];
    if (!skin?.joints?.length) continue;
    const bones = skin.joints.map((jointIndex) => nodeCache[jointIndex]);
    const inverseMatrices = skin.inverseBindMatrices === undefined
      ? bones.map(() => new THREE.Matrix4())
      : (() => {
          const data = makeAttribute(json, binary, skin.inverseBindMatrices).array;
          return bones.map((_, index) => new THREE.Matrix4().fromArray(data.slice(index * 16, index * 16 + 16)));
        })();
    const skeleton = new THREE.Skeleton(bones, inverseMatrices);
    mesh.bind(skeleton, mesh.matrixWorld.clone());
    mesh.normalizeSkinWeights();
  }

  root.userData.animations = (json.animations || []).map((anim, animIndex) => {
    const tracks = [];
    (anim.channels || []).forEach((channel) => {
      const targetNode = nodeCache[channel.target?.node];
      const path = channel.target?.path;
      const sampler = anim.samplers?.[channel.sampler];
      if (!targetNode || !sampler || !path) return;

      const prop = path === 'translation' ? 'position'
        : path === 'rotation' ? 'quaternion'
          : path === 'scale' ? 'scale' : null;
      if (!prop) return;

      const times = Array.from(makeAttribute(json, binary, sampler.input).array);
      const outAttr = makeAttribute(json, binary, sampler.output);
      const itemSize = outAttr.itemSize;
      let values;
      if (sampler.interpolation === 'CUBICSPLINE') {
        values = new Float32Array(times.length * itemSize);
        for (let k = 0; k < times.length; k += 1) {
          const srcOffset = (k * 3 + 1) * itemSize;
          for (let c = 0; c < itemSize; c += 1) {
            values[k * itemSize + c] = outAttr.array[srcOffset + c];
          }
        }
      } else {
        values = new Float32Array(outAttr.array);
      }

      const TrackType = prop === 'quaternion' ? THREE.QuaternionKeyframeTrack : THREE.VectorKeyframeTrack;
      const track = new TrackType(`${targetNode.name}.${prop}`, times, Array.from(values));
      tracks.push(track);
    });
    return new THREE.AnimationClip(anim.name || `Anim_${animIndex}`, -1, tracks);
  });

  root.userData.isSharedGlbAsset = true;
  return root;
}

export function cloneRiggedGlb(source) {
  const clone = source.clone(true);
  clone.userData.animations = source.userData?.animations || [];
  const sourceNodes = [];
  const clonedNodes = [];
  source.traverse((node) => sourceNodes.push(node));
  clone.traverse((node) => clonedNodes.push(node));
  const nodeMap = new Map(sourceNodes.map((node, index) => [node, clonedNodes[index]]));

  sourceNodes.forEach((node) => {
    if (!node.isSkinnedMesh || !node.skeleton) return;
    const target = nodeMap.get(node);
    const bones = node.skeleton.bones.map((bone) => nodeMap.get(bone));
    const inverses = node.skeleton.boneInverses.map((matrix) => matrix.clone());
    target.bind(new THREE.Skeleton(bones, inverses), node.bindMatrix.clone());
    target.normalizeSkinWeights();
  });

  return clone;
}

export function attachRiggedGarment(characterRoot, garmentRoot, options = {}) {
  const bodyMesh = characterRoot.getObjectByProperty('isSkinnedMesh', true);
  let sourceMesh = null;
  garmentRoot.traverse((node) => {
    if (!sourceMesh && node.isMesh) sourceMesh = node;
  });
  if (!bodyMesh?.skeleton || !sourceMesh) return null;

  characterRoot.updateMatrixWorld(true);
  garmentRoot.updateMatrixWorld(true);
  const parent = bodyMesh.parent || characterRoot;
  const parentInverse = parent.matrixWorld.clone().invert();
  const characterToParent = parentInverse.multiply(characterRoot.matrixWorld.clone());
  const sourceToCharacter = garmentRoot.matrixWorld.clone().invert().multiply(sourceMesh.matrixWorld);
  const fit = new THREE.Matrix4().compose(
    new THREE.Vector3(...(options.position || [0, 0, 0])),
    new THREE.Quaternion(),
    new THREE.Vector3(...(options.scale || [1, 1, 1]))
  );

  const geometry = sourceMesh.geometry.clone();
  geometry.applyMatrix4(characterToParent.clone().multiply(fit).multiply(sourceToCharacter));
  geometry.computeBoundingSphere();

  const allowedNames = new Set(options.bones || []);
  const skeleton = bodyMesh.skeleton;
  const candidates = skeleton.bones
    .map((bone, index) => ({ bone, index }))
    .filter(({ bone }) => allowedNames.has(bone.name))
    .map(({ bone, index }) => ({
      index,
      position: bone.getWorldPosition(new THREE.Vector3()).applyMatrix4(parentInverse)
    }));
  if (!candidates.length) return null;

  const positions = geometry.getAttribute('position');
  const skinIndices = new Uint16Array(positions.count * 4);
  const skinWeights = new Float32Array(positions.count * 4);
  const vertex = new THREE.Vector3();
  for (let i = 0; i < positions.count; i += 1) {
    vertex.fromBufferAttribute(positions, i);
    const closest = candidates
      .map((joint) => ({
        index: joint.index,
        distance: Math.max(0.025, vertex.distanceTo(joint.position))
      }))
      .sort((a, b) => a.distance - b.distance)
      .slice(0, 4);
    const raw = closest.map(({ distance }) => 1 / (distance * distance));
    const total = raw.reduce((sum, value) => sum + value, 0);
    closest.forEach((joint, slot) => {
      skinIndices[i * 4 + slot] = joint.index;
      skinWeights[i * 4 + slot] = raw[slot] / total;
    });
  }
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));

  const garment = new THREE.SkinnedMesh(geometry, sourceMesh.material.clone());
  garment.name = options.name || sourceMesh.name || 'Player garment';
  garment.userData.teamTint = Boolean(options.teamTint);
  garment.castShadow = true;
  garment.receiveShadow = true;
  garment.bind(skeleton, bodyMesh.bindMatrix.clone());
  garment.normalizeSkinWeights();
  parent.add(garment);
  return garment;
}
