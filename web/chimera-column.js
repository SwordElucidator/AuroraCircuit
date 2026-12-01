// Local coordinates shared by the instanced stone column and its solid sections.
export const chimeraPitch=(range,fan)=>Math.max(fan ? 1.05 : 1.38,range/255);
export function chimeraCell(cell,i,length,pitch,fan){
  const depth=Math.min(pitch,length-i*pitch);
  cell.width=fan ? (.26+.13*Math.sin(i*1.4))*(.55+.45*Math.min(1,i/3)) : i===0 ? 1.28 : 1.42;
  cell.angle=fan ? .4+.46*Math.sin(i*.77) : .13*Math.sin(i*.78)+.52;
  cell.depth=depth*(fan ? .68 : 1);
  cell.z=-length+i*pitch+depth*.5;
  return cell;
}
