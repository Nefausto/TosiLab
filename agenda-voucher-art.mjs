export const templates = [["night", "El arte de la pausa"], ["birthday", "Feliz cumple"]];
export const contact = "tosilab.com.ar · +54 9 221 632-4432";
const ns = "http://www.w3.org/2000/svg";
const ink = "#081724", gold = "#D8AA62", bone = "#FCFAF5", teal = "#107A74", aqua = "#35C7BA";
const serif = "Georgia, serif", sans = "Arial, sans-serif";
const ix = new Intl.Segmenter("es-AR", { granularity: "grapheme" });

export function fitVoucherText(text, measure, width, maxLines, preferred, minimum) {
  const linesAt = size => {
    const lines = [];
    for (const paragraph of String(text).trim().split(/\r?\n/)) {
      let line = "";
      for (const word of paragraph.trim().split(/\s+/)) {
        const next = line ? line + " " + word : word;
        if (measure(next, size) <= width) { line = next; continue; }
        if (line) lines.push(line);
        line = "";
        for (const { segment } of ix.segment(word)) {
          if (line && measure(line + segment, size) > width) { lines.push(line); line = ""; }
          line += segment;
        }
      }
      lines.push(line);
    }
    return lines;
  };
  for (let size = preferred; size >= minimum; size--) {
    const lines = linesAt(size);
    if (lines.length <= maxLines && lines.every(line => measure(line, size) <= width)) return { lines, size, overflow: false };
  }
  return { lines: linesAt(minimum).slice(0, maxLines), size: minimum, overflow: true };
}

const element = (tag, attrs, words) => {
  const node = document.createElementNS(ns, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  if (words != null) node.textContent = words;
  return node;
};
const path = (d, stroke, fill = "none", width = 2) => element("path", { d, stroke, fill, "stroke-width": width });
const box = (x, y, width, height, fill, stroke = "none") => element("rect", { x, y, width, height, fill, stroke });
const ring = (cx, cy, rx, ry, stroke, fill = "none") => element("ellipse", { cx, cy, rx, ry, stroke, fill, "stroke-width": 2 });
const text = (words, x, y, size, family, fill, style = "normal") => element("text", { x, y, "font-size": size, "font-family": family, fill, "font-style": style }, words);

function sprig(x,y,rotation,count) {
  const g = element("g", { transform:`translate(${x} ${y}) rotate(${rotation})` });
  g.append(path(`M0 0Q-16 -75 0 ${-count*27-11}`,gold));
  for (let i=1;i<=count;i++) {
    const y = -i*27;
    g.append(path(`M-6 ${y}q-37 3 -40 -26q31 -1 40 26m-1 -5q6 -31 34 -36q-2 27 -34 36`,gold,"none",1.5));
  }
  return g;
}

function ornaments(art, birthday) {
  if (birthday) {
    art.append(sprig(1005,207,-63,5), sprig(1284,518,155,5),
      path("M798 0C857 190 1115 135 1238 304Q1266 404 1400 488V0Z", "none",ink),
      path("M898 0Q931 92 1088 137Q1232 168 1282 291Q1311 408 1400 439V396Q1348 364 1320 278Q1262 136 1107 103Q1001 77 977 0Z","none",gold),
      path("M977 0Q1001 77 1107 103Q1262 136 1320 278Q1348 364 1400 396V376Q1364 350 1340 271Q1283 122 1112 86Q1038 66 1007 0Z","none",teal),
      path("M762 511V411a110 110 0 0 1 220 0v100M774 500V411a98 98 0 0 1 196 0v89",gold),
      path("M855 498v-85q15 -11 33 0v85z",gold,teal), path("M871 413v-16m0 0q-32 -15 4 -58q25 43 -4 58z",gold,gold),
      path("M820 495q53 13 105 0q-3 28 -45 36l13 13h-42l12 -13q-39 -8 -43 -36z",gold,gold));
    for(let i=0;i<13;i++) {
      const a=(190+i*14)*Math.PI/180;
      art.append(path(`M${872+46*Math.cos(a)} ${371+46*Math.sin(a)}L${872+61*Math.cos(a)} ${371+61*Math.sin(a)}`,gold,"none",1.5));
    }
  } else {
    art.append(sprig(1001,604,-17,8),sprig(1160,604,14,11),sprig(1218,641,53,6));
    for (const [cx,cy,rx,ry,r] of [[1076,581,123,42,-6],[1071,518,99,37,8],[1051,461,69,29,13],[1172,626,57,28,-17]]) {
      const g=element("g",{transform:`rotate(${r} ${cx} ${cy})`});
      g.append(ring(cx,cy,rx,ry,gold,ink),path(`M${cx-rx*.83} ${cy-6}q${rx*.62} ${ry*.93} ${rx*1.35} ${-ry*.06}`,gold,"none",1.1));
      for(let i=0;i<7;i++) g.append(path(`M${cx-rx*.72+i*6} ${cy+ry*.33}l${15+i*3} 8`,gold,"none",.65));
      art.append(g);
    }
    art.append(path("M1020 624c-160 -22 -196 64 53 58s237 -72 155 -68M976 617c-207 33 -124 111 123 87s211 -91 171 -93M951 610c-220 47 -110 139 160 109s218 -105 175 -112",gold,"none",1.5),sprig(1238,670,152,5));
  }
}

export function voucherArt(voucher, options = {}) {
  const birthday = options.template === "birthday";
  const color = birthday ? ink : bone, accent = birthday ? teal : aqua;
  const svg = element("svg", { width: 1400, height: 1050, viewBox: "0 0 1400 1050", role: "img", "aria-label": "Vista previa del voucher" });
  const art=element("g", { "aria-hidden": "true" });
  art.append(box(0,0,1400,1050,birthday?bone:ink));
  const defs = element("defs", {});
  const pattern = element("pattern", { id:"voucher-paper", width:67,height:59,patternUnits:"userSpaceOnUse" });
  for(let i=0;i<35;i++) pattern.append(element("circle",{cx:(i*17.3)%67,cy:(i*i*4.7)%59,r:i%4===0?1:.65,fill:birthday?ink:bone,opacity:birthday?.055:.09}));
  defs.append(pattern);
  art.append(defs,box(0,0,1400,1050,"url(#voucher-paper)"));
  ornaments(art,birthday);
  art.append(box(44,44,1312,962,"none",birthday?ink:teal),path("M72 32H1328Q1328 60 1368 72V978Q1328 987 1328 1018H72Q72 987 32 978V72Q72 60 72 32Z",gold,"none",3),
    path("M111 853H666L700 835L734 853H1289M111 863H666L700 881L734 863H1289",gold,"none",2),
    path("M700 849l9 9 -9 9 -9 -9z",teal,teal));
  const logo = element("image", { x:birthday?111:1170, y:birthday?106:880, width:birthday?119:108, height:birthday?103:67, href:options.logo || "/assets/logo-tosilab.webp" });
  if (!birthday) art.append(box(1166,879,116,69,bone));
  art.append(logo);
  svg.append(art);
  const words = element("g", {}), ctx=document.createElement("canvas").getContext("2d");
  let overflow = false;
  const add = (s,x,y,size,font=serif,c=color,style="normal") => words.append(text(s,x,y,size,font,c,style));
  function fit(str,x,y,width,maxLines,size,min,font=serif,c=color,style="normal") {
    const measured = (line, px) => { ctx.font = `${style} ${px}px ${font}`; return ctx.measureText(line).width; };
    const fitted = fitVoucherText(str,measured,width,maxLines,size,min);
    overflow ||= fitted.overflow;
    fitted.lines.forEach((line,i)=>add(line,x,y+i*Math.ceil(fitted.size*1.14),fitted.size,font,c,style));
  }
  add(birthday?"VOUCHER DE CUMPLEAÑOS":"VOUCHER DE REGALO",birthday?260:111,157,25,sans,birthday?teal:gold);
  add(birthday?"¡Feliz":"El arte",106,birthday?390:320,birthday?122:125);
  add(birthday?"cumple!":"de la pausa.",106,birthday?521:447,birthday?122:125);
  if (birthday) add("Pedí un deseo",744,583,39);
  fit(options.recipient || voucher.beneficiary_name || "Nombre del destinatario",111,birthday?614:545,birthday?590:668,2,64,32);
  fit(voucher.service_name || (voucher.kind === "amount" ? "Voucher de regalo" : "Servicio"),birthday?744:111,birthday?674:663,birthday?510:680,2,39,23);
  if (voucher.service_duration_minutes) add(`${voucher.service_duration_minutes} minutos`,birthday?744:111,birthday?769:754,29,sans,accent);
  if (options.dedication) fit(options.dedication,111,birthday?730:793,birthday?600:695,birthday?4:3,birthday?28:23,birthday?18:16,serif,color,"italic");
  const date = iso => iso?.split("-").reverse().join("/");
  [["EMISIÓN",date(voucher.issued_on),111,178],["VENCIMIENTO",date(voucher.expires_on)||"Sin vencimiento",326,220],["CÓDIGO",voucher.code||"Al emitir",574,380]]
    .forEach(([label,value,x,width])=>{ add(label,x,919,19,sans,birthday?"#74532F":gold); fit(value||"—",x,959,width,1,27,19,sans); });
  fit(options.contact ?? contact,978,982,311,1,20,13,sans);
  svg.append(words);
  return { svg, overflow };
}
