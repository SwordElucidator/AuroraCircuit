// Offline only. All returned indices address the portrait's original vertices.
import { MeshoptSimplifier as opt } from "meshoptimizer";

function chartLabels(indices, vertices) {
  const parent = Uint32Array.from({ length: vertices }, (_, i) => i);
  function root(i) {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  }
  for (let i = 0; i < indices.length; i += 3) {
    const a = root(indices[i]), b = root(indices[i + 1]), c = root(indices[i + 2]);
    parent[b] = a;
    parent[c] = a;
  }
  for (let i = 0; i < vertices; i++) parent[i] = root(i);
  return parent;
}

// At the farthest seat, a whole disconnected fleck may be only a few
// pixels wide. Drop only such complete charts; never tear a hole in a face.
function pruneFlecks(indices, xyz, chart, target) {
  const pieces=new Map();
  for(let i=0;i<indices.length;i+=3){
    const key=chart[indices[i]];
    let piece=pieces.get(key);
    if(!piece){piece={key,count:0,min:[Infinity,Infinity,Infinity],max:[-Infinity,-Infinity,-Infinity]};pieces.set(key,piece);}
    piece.count++;
    for(let j=i;j<i+3;j++) for(let axis=0;axis<3;axis++){
      const value=xyz[indices[j]*3+axis];
      piece.min[axis]=Math.min(piece.min[axis],value);
      piece.max[axis]=Math.max(piece.max[axis],value);
    }
  }
  let lo=Infinity,hi=-Infinity;
  for(const p of pieces.values()){lo=Math.min(lo,p.min[1]);hi=Math.max(hi,p.max[1]);}
  const height=hi-lo;
  const small=[...pieces.values()].map(p=>({...p,diameter:Math.hypot(...p.max.map((v,i)=>v-p.min[i]))}))
    .filter(p=>p.diameter<height*.025).sort((a,b)=>a.diameter-b.diameter);
  let count=indices.length/3;
  const dropped=new Set();
  for(const p of small){if(count<=target)break;dropped.add(p.key);count-=p.count;}
  if(count>target || !count)return indices;
  const kept=new Uint32Array(count*3);
  for(let i=0,k=0;i<indices.length;i+=3)if(!dropped.has(chart[indices[i]])){
    kept.set(indices.subarray(i,i+3),k);k+=3;
  }
  return kept;
}

export function battleAttributes(normals, uv, joints, skin, names, face) {
  const width = 5 + names.length + (face ? 3 : 0);
  if (width > 32) throw Error("Battle skin exceeds meshoptimizer attribute capacity");
  const count = normals.length / 3;
  const features = new Float32Array(count * width);
  const weights = [.20, .20, .20, 1.8, 1.8, ...names.map(() => .35)];
  if (face) weights.push(.7, .8, 1.1);
  const scale = skin instanceof Uint8Array ? 1 / 255 : skin instanceof Uint16Array ? 1 / 65535 : 1;
  for (let i = 0; i < count; i++) {
    const k = i * width;
    features[k] = normals[i*3]; features[k+1] = normals[i*3+1]; features[k+2] = normals[i*3+2];
    features[k+3] = uv[i*2]; features[k+4] = uv[i*2+1];
    for (let j = 4*i; j < 4*i+4; j++) features[k+5+joints[j]] += skin[j]*scale;
    if (face) for (let j = 0; j < 3; j++) features[k+5+names.length+j] = face[3*i+j];
  }
  return { features, weights };
}

export function battleLevels(portrait, xyz, attributes, targets) {
  const { features, weights } = attributes;
  const chart = chartLabels(portrait, xyz.length/3);
  let current = portrait, separate;
  function single(input, positions, target, limit, flags) {
    return opt.simplifyWithAttributes(input, positions, 3, features, weights.length, weights, null, target*3, limit, flags)[0];
  }
  return targets.map((target, level) => {
    if (current.length <= target*3) return current;
    // First preserve every attribute seam. For dense scanned hair this can
    // stall above budget. Allow simplification within each connected chart
    // in that case, then check the output against the original chart labels.
    let result = single(current, xyz, target, .04, ["Regularize"]);
    if (result.length > target*3) {
      if (!separate) {
        separate = xyz.slice();
        for (let i=0; i<chart.length; i++) {
          const seed=chart[i]*.73;
          separate[3*i] += .00008*Math.sin(seed);
          separate[3*i+1] += .00008*Math.cos(seed);
          separate[3*i+2] += .00008*Math.sin(seed*1.52);
        }
      }
      result = single(current, separate, target, 1, ["Permissive","Regularize"]);
    }
    // Some scans contain thousands of subpixel, disconnected fragments.
    // Prune only after trying a chart-preserving collapse at the same budget.
    if (result.length > target*3) {
      const pruned = single(current, separate, target, 1, ["Permissive","Regularize","Prune"]);
      if (pruned.length) result = pruned;
    }
    if (result.length > target*3 && level === targets.length-1) result = pruneFlecks(result, xyz, chartLabels(result, xyz.length/3), target);
    if (!result.length || result.length > target*3) throw Error("Could not safely meet battle triangle target "+target+" ("+result.length/3+")");
    for (let i=0; i<result.length; i+=3) {
      const c = chart[result[i]];
      if (chart[result[i+1]]!==c || chart[result[i+2]]!==c) throw Error("Battle collapse crossed a portrait chart");
    }
    current = result;
    return result;
  });
}
