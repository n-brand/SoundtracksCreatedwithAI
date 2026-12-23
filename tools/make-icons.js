// Erzeugt die PWA-Icons (PNG) ohne Abhaengigkeiten: node tools/make-icons.js
const zlib = require('zlib'), fs = require('fs'), path = require('path');
function crc(buf){let c,crc=~0;for(let n=0;n<buf.length;n++){c=(crc^buf[n])&0xff;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;crc=(crc>>>8)^c;}return ~crc>>>0;}
function chunk(t,d){const l=Buffer.alloc(4);l.writeUInt32BE(d.length);const td=Buffer.concat([Buffer.from(t),d]);const c=Buffer.alloc(4);c.writeUInt32BE(crc(td));return Buffer.concat([l,td,c]);}
function png(size, maskable){
  const raw=Buffer.alloc((size*4+1)*size);
  const cx=size/2, R=size*(maskable?0.30:0.36); // Kreisradius (maskable: kleiner, Safe-Zone)
  for(let y=0;y<size;y++){raw[y*(size*4+1)]=0;for(let x=0;x<size;x++){
    const t=(x+y)/(2*size);
    let r=Math.round(124+(255-124)*t*0.0+ (255-124)*0), g,b;
    // Hintergrund: Verlauf violett -> pink
    r=Math.round(106+(236-106)*t); g=Math.round(27+(72-27)*t); b=Math.round(154+(153-154)*t);
    let a=255;
    if(!maskable){ // abgerundetes Quadrat
      const rr=size*0.22, dx=Math.max(rr-x,0,x-(size-1-rr)), dy=Math.max(rr-y,0,y-(size-1-rr));
      if(dx*dx+dy*dy>rr*rr) a=0;
    }
    // dunkler Kreis
    const d=Math.hypot(x-cx,y-cx);
    if(d<R){r=18;g=18;b=24;}
    // Play-Dreieck
    const tx=(x-cx)/R, ty=(y-cx)/R; // -1..1
    if(d<R && tx>-0.3 && tx<0.55 && Math.abs(ty)<(0.55-tx)*0.9+0.0 && Math.abs(ty)<(tx+0.3)*1.2){r=255;g=255;b=255;}
    const o=y*(size*4+1)+1+x*4;raw[o]=r;raw[o+1]=g;raw[o+2]=b;raw[o+3]=a;}}
  const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(size,0);ihdr.writeUInt32BE(size,4);ihdr[8]=8;ihdr[9]=6;
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('IDAT',zlib.deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);
}
const out=path.join(__dirname,'..','icons');
fs.writeFileSync(path.join(out,'icon-192.png'),png(192,false));
fs.writeFileSync(path.join(out,'icon-512.png'),png(512,false));
fs.writeFileSync(path.join(out,'icon-maskable-512.png'),png(512,true));
console.log('Icons geschrieben');
