import art_water_barrel from "./poiArt/water_barrel.webp";
import art_water_cube from "./poiArt/water_cube.webp";
import art_water_tank from "./poiArt/water_tank.webp";
import art_water_tower from "./poiArt/water_tower.webp";
import art_water_well from "./poiArt/water_well.webp";
import art_bed_empty from "./poiArt/bed_empty.webp";
import art_bed_seedling from "./poiArt/bed_seedling.webp";
import art_bed_cabbage from "./poiArt/bed_cabbage.webp";
import art_bed_tomato from "./poiArt/bed_tomato.webp";
import art_corn from "./poiArt/corn.webp";
import art_bed_potato from "./poiArt/bed_potato.webp";
import art_bed_beet from "./poiArt/bed_beet.webp";
import art_bed_carrot from "./poiArt/bed_carrot.webp";
import art_bed_onion from "./poiArt/bed_onion.webp";
import art_bed_sunflower from "./poiArt/bed_sunflower.webp";
// Compact map-only 2.5D illustrations. No external images, mesh or animation.
const outline = '#263143';
const shape = (d, fill, stroke = outline, width = 2.5) =>
  `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
const ellipse = (cx,cy,rx,ry,fill,stroke=outline) =>
  `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${fill}" stroke="${stroke}" stroke-width="2"/>`;
const rect = (x,y,w,h,fill,rx=2) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" stroke="${outline}" stroke-width="2"/>`;
const line = (d,c,w=3) => shape(d,'none',c,w);
const model = (svg,color,size,local=false) => Object.freeze({svg,color,size,local,base:57,walls:[],fx:'',staticOnly:true});

const trunk = shape('M27 34H37L39 55 31 58 24 54Z','#9a6541') + shape('M33 35H37L39 55 31 58Z','#69452f','none');
const leafy = (fruit='') => trunk +
  shape('M7 34Q2 20 15 16Q17 5 31 7Q43 1 50 14Q63 16 58 30Q64 41 47 44Q37 52 25 44Q10 49 7 34Z','#4a9d57') +
  shape('M43 12Q58 13 54 28Q63 41 46 43Q36 49 26 43Q37 39 40 30Q46 25 43 12Z','#286c43','none') +
  shape('M13 25Q15 11 31 12Q39 9 44 17Q35 16 29 24Q22 30 13 25Z','#85c86b','none') +
  (fruit ? ellipse(19,31,4,4,fruit)+ellipse(40,23,4,4,fruit)+ellipse(33,38,4,4,fruit) : '');
const pine = trunk +
  shape('M32 5 51 29H43L58 47 32 54 6 47 21 29H13Z','#3c9964') +
  shape('M32 5 51 29H43L58 47 32 54Z','#225c47','none') +
  line('M32 16 15 39','#8bcc8d',3);
const ore = (body,light,crystal) =>
  shape('M5 45 13 24 31 15 45 22 58 42 53 53 27 59 9 53Z',body) +
  shape('M13 24 31 15 45 22 32 36 15 37Z',light) +
  shape('M32 36 45 22 58 42 53 53 27 59Z','#3b4658') +
  shape('M14 37 23 30 31 35 27 44 17 46Z',crystal) +
  shape('M38 40 46 32 51 41 45 49 37 48Z',crystal);
const plantBed = shape('M7 48 30 40 57 48 33 60Z','#a7794d') + shape('M7 48 33 60 57 48 55 54 33 62 9 54Z','#755033');
const stem = line('M32 50V15M32 42 18 28M32 34 47 21','#397e45',4);
const leaf = (x,y,flip=false) => shape(`M${x} ${y}q${flip?'-13 -1 -14 -12':'13 -1 14 -12'}q${flip?'13 -1 14 12':'-13 -1 -14 12'}Z`,'#78bb59');
const wheat = plantBed + [19,31,43].map((x,i)=>line(`M${x} 49V${16+i*3}`,'#9b7635',3)+
  [0,1,2].map(j=>ellipse(x-4,21+i*3+j*7,4,5,'#efca64')+ellipse(x+4,18+i*3+j*7,4,5,'#f8db83')).join('')).join('');
const corn = plantBed+stem+leaf(31,43,true)+leaf(34,37)+
  shape('M25 35Q18 20 28 13Q39 16 36 34L31 44Z','#f4c84f')+line('M28 20V32M32 21V34','#d7a338',2);
const flower = (color) => plantBed+stem+leaf(31,43,true)+leaf(34,37)+
  ellipse(25,18,8,7,color)+ellipse(39,20,7,7,color)+ellipse(32,12,7,7,color)+ellipse(32,22,4,4,'#e7c56e');
const cotton = plantBed+stem+leaf(31,43,true)+leaf(34,37)+
  [ [20,22],[34,15],[45,24] ].map(([x,y])=>ellipse(x,y,8,7,'#f2eee3')+ellipse(x+2,y-2,4,4,'#ffffff','none')).join('');
const tower = shape('M12 52 20 24H26L20 52Z','#8197a8')+shape('M44 52 38 24H44L52 52Z','#8197a8')+line('M19 48H46M21 36 44 48M43 36 19 48','#4d6074',3)+
  rect(13,10,38,24,'#438bc1',6)+ellipse(32,11,19,6,'#a8def1')+shape('M35 17H49V27L35 33Z','#316e9b','none')+
  shape('M32 18Q23 29 32 31Q41 29 32 18Z','#e7faff','none');
const barrel = rect(13,17,38,39,'#3d8fb7',8)+ellipse(32,17,19,7,'#9cd9ec')+
  shape('M36 24H49V49Q43 55 36 55Z','#286787','none')+line('M14 30H50M14 45H50','#b8d7e3',3)+line('M20 37C20 29 29 29 32 37S44 45 44 37 35 29 32 37 20 45 20 37Z','#f7ffff',2.6);
const bench = shape('M10 34 48 34 58 41 20 41Z','#c78f50')+shape('M20 41 58 41 58 47 20 47Z','#956035')+
  shape('M10 34 20 41 20 47 10 40Z','#724a30')+rect(12,13,38,16,'#d7a165')+line('M13 30H50M15 20H48','#946139',2)+
  shape('M17 29H22V56H17ZM45 29H50V56H45Z','#667687');
const lamp = shape('M27 51H37L42 57H22Z','#657687')+rect(29,17,6,36,'#657687')+
  shape('M21 17 25 7H39L43 17 39 29H25Z','#e8c86d')+shape('M32 8H39L43 17 39 29H32Z','#c69235','none')+line('M21 17H43','#657687',3);
const person=(shirt,hair,quest=false) => shape('M12 56V43Q13 31 32 30Q51 31 52 43V56Z',shirt)+
  shape('M36 32Q50 34 52 43V56H38Z','#344962','none')+ellipse(32,23,13,15,'#edc39a')+
  shape('M19 19Q18 5 32 6Q46 6 45 22L37 15 27 18Z',hair)+
  line('M27 24H28M36 24H37','#263143',2)+line('M28 31Q32 33 36 31','#9b6447',2)+
  (quest?rect(45,4,13,24,'#f0c65e',4)+line('M51.5 9V17M51.5 22V23','#523a24',2.6):'');
const pin=(color,inner) => shape('M32 58 12 33Q4 14 20 7Q32 1 44 7Q60 14 52 33Z',color)+ellipse(32,22,10,10,inner);
const illustrated = (image,color,size=25) => Object.freeze({image,color,size,local:true,base:58,walls:[],fx:"",staticOnly:false});
export const MAP_POI_SMALL_ASSETS = Object.freeze({
  tree:model(leafy(),'#55a967',21),
  pine:model(pine,'#438f65',21,true),
  lumber_leaf:model(leafy(),'#55a967',22,true),
  rock:model(ore('#8b96a2','#c6d0d5','#9aa8b4'),'#aebac7',18),
  stone_node:model(ore('#8795a3','#cad2d9','#e2e8eb'),'#aebac7',19,true),
  coal_node:model(ore('#526171','#8e9ba8','#232d3b'),'#8391a0',19,true),
  metal_node:model(ore('#6d8294','#a6b9c9','#a4d5e5'),'#8fc5e1',19,true),
  copper_node:model(ore('#826c60','#c3a28b','#e49965'),'#e49c61',19,true),
  bench:model(bench,'#cf985b',19),
  lamp:model(lamp,'#f7d67e',19),
  wheat:illustrated(art_bed_seedling,'#efca64'),
  apple:model(leafy('#e55b57'),'#88c66f',21,true),
  orange:model(leafy('#f7aa39'),'#e8a43c',21,true),
  corn:illustrated(art_corn,"#86d2f3"),
  flax:Object.freeze({...model(flower('#8ba5ed'),'#9db5f5',23,true),staticOnly:false}),
  cotton:Object.freeze({...model(cotton,'#e9e9da',23,true),staticOnly:false}),
  water_tower:illustrated(art_water_tower,"#86d2f3"),
  water_barrel:illustrated(art_water_barrel,"#86d2f3"),
  npc:model(person('#718eae','#624a3d'),'#a2bdd8',24),
  quest_npc:model(person('#557fbb','#644a3c',true),'#f4cb69',26),
  vitya:model(person('#78985d','#827063',true),'#accc82',26),
  sasha:model(person('#477fbd','#624a39',true),'#89bded',26),
  marker:model(pin('#8398b3','#e5edf6'),'#acb8c5',17),
  water_cube:illustrated(art_water_cube,"#8ac56b"),
  water_tank:illustrated(art_water_tank,"#8ac56b"),
  water_well:illustrated(art_water_well,"#8ac56b"),
  bed_empty:illustrated(art_bed_empty,"#8ac56b"),
  bed_seedling:illustrated(art_bed_seedling,"#8ac56b"),
  bed_cabbage:illustrated(art_bed_cabbage,"#8ac56b"),
  bed_tomato:illustrated(art_bed_tomato,"#8ac56b"),
  bed_potato:illustrated(art_bed_potato,"#8ac56b"),
  bed_beet:illustrated(art_bed_beet,"#8ac56b"),
  bed_carrot:illustrated(art_bed_carrot,"#8ac56b"),
  bed_onion:illustrated(art_bed_onion,"#8ac56b"),
  bed_sunflower:illustrated(art_bed_sunflower,"#8ac56b"),
  spawn:model(pin('#459d6e','#dcf6dd'),'#93dfaa',22),
});
