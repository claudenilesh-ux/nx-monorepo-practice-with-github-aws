/* <archloom-character>: an interactive character drawn in SVG. No dependencies, no network requests.
 *
 *   her.look    = { hair, clothes, print, pose, hat, ears, extra, eyes,          names from customElements.get("archloom-character").parts
 *                   skin, hairColor, top, trim, headset, accent, sign }          colours, and up to 16 letters for the sign
 *   her.emotion = "neutral" | "happy" | "curious" | "confused" | "impressed" | "sorry" | "surprised"
 *   her.state   = "idle" | "listening" | "thinking" | "speaking"
 *   her.level   = 0..1          loudness you measured yourself: the mouth follows it while she is speaking
 *   her.play(sound, opts?)      speaks a sound (URL, File or AudioBuffer) with lip sync, resolves when it ends
 *                               opts.track = a saved analyse() result; opts.moods = [{ t: 0, emotion: "happy" }, ...]
 *   her.react(emotion, ms)      shows a feeling, then goes back
 *   her.lookAt(x, y)            position on the page to look at; the pointer does this by itself
 *   her.stop()                  silence, back to idle
 *   events: "statechange", "poke" (detail.part = "face" | "hat" | "ears"; preventDefault() keeps her still)
 *   attributes: state, emotion, look (JSON), still (a picture that does not move)
 */
(() => {
// ==== the drawing ====
const mir=x=>`<g transform="translate(640 0) scale(-1 1)">${x}</g>`,both=x=>x+mir(x);
const p=(d,fill,x="")=>`<path fill="${fill}" d="${d}" ${x}/>`,s=(d,c,w,x="")=>`<path fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" d="${d}" ${x}/>`;
const v=(names,x,not="")=>`<g data-v="${names}"${not?` data-not="${not}"`:""}>${x}</g>`;
const H="var(--hair)",HD="var(--hdark)",HS="var(--shine)",J="var(--jacket)",JS="var(--jshade)",JL="var(--jlight)",T="var(--shirt)",TS="var(--sshade)",S="var(--skin)",SH="var(--shade)",A="var(--flower)",G="var(--set)",I="var(--ink)";
const FACE="M236 178C234 118 268 92 320 92S406 118 404 178C404 246 372 300 320 300S238 246 236 178Z";
const TORSO="M270 350C220 364 178 376 162 420C150 470 146 540 148 640H492C494 540 490 470 478 420C462 376 420 364 370 350Z";
const leaf=(x,y,r)=>`<g transform="translate(${x} ${y}) rotate(${r})"><path fill="var(--shirt)" d="M0 -17C10 -8 10 6 0 16C-10 6 -10 -8 0 -17ZM-3 14C-16 14 -20 4 -20 -4C-10 -4 -4 4 -3 14ZM3 14C16 14 20 4 20 -4C10 -4 4 4 3 14Z"/></g>`;
const pat=(id,w,h,x)=>`<pattern id="${id}" width="${w}" height="${h}" patternUnits="userSpaceOnUse">${x}</pattern>`;
const PATS={stripes:pat("p-stripes",40,34,`<rect y="6" width="40" height="12" fill="var(--shirt)"/>`),dots:pat("p-dots",44,44,`<circle cx="11" cy="11" r="6" fill="var(--shirt)"/><circle cx="33" cy="33" r="6" fill="var(--shirt)"/>`),
 leaves:pat("p-leaves",92,92,leaf(24,26,-20)+leaf(70,70,30)),
 confetti:pat("p-confetti",80,80,s("M12 14l9 6M60 10l-4 9M34 44l10 -3M8 60l6 8M66 58l9 3",T,5)+s("M44 18a6 6 0 1 0 6 6M20 40a5 5 0 1 0 5 5M54 70a6 6 0 1 0 6 6",A,5))};
const prints=f=>Object.keys(PATS).map(k=>v("print-"+k,f(`url(#p-${k})`))).join("");
// --- hair: back sits behind the body, front sits over the face ---
const SIDE="M298 74C240 80 214 128 226 222C236 200 238 180 250 166C276 152 294 124 302 98C322 136 372 154 392 166C402 180 404 200 414 222C428 128 392 68 330 68C316 68 306 70 298 74Z";
const MID="M320 70C250 66 212 122 226 218C236 196 238 178 250 164C284 148 308 120 320 92C332 120 356 148 390 164C402 178 404 196 414 218C428 122 390 66 320 70Z";
const UP="M320 68C246 66 212 122 228 206C236 190 238 176 246 162C258 128 290 114 320 114S382 128 394 162C402 176 404 190 412 206C428 122 394 66 320 68Z";
const FRINGE="M320 68C246 66 210 122 226 214C236 196 238 182 244 168C272 176 296 170 304 152C314 172 366 178 396 168C402 182 404 196 414 214C430 122 394 66 320 68Z";
const gl=s("M258 120C268 104 280 96 294 91M342 88C362 93 378 106 388 124",HS,6);
const fuzzy=(cx,cy,rx,ry,n,r,c)=>Array.from({length:n},(_,i)=>{const a=i/n*6.283;return `<circle cx="${(cx+rx*Math.cos(a)).toFixed(0)}" cy="${(cy+ry*Math.sin(a)).toFixed(0)}" r="${r}" fill="${c}"/>`}).join("");
const HAIR={
 waves:["Long waves",p("M320 60C228 60 204 126 210 200C214 262 170 300 158 366C146 420 172 452 214 446C250 462 276 456 290 440H350C364 456 390 462 426 446C468 452 494 420 482 366C470 300 426 262 430 200C436 126 412 60 320 60Z",HD),
  p(SIDE,H)+gl+both(`<g data-swing="226 200 .45">${p("M224 180C206 246 206 290 186 340C170 376 172 404 180 424C168 436 156 432 148 422C152 456 190 468 212 450C234 430 216 404 224 372C240 326 230 240 240 190Z",H)}${s("M216 270C212 312 194 346 188 384C186 402 190 412 198 420",HS,5)}</g>`)],
 straight:["Long straight",p("M320 58C226 58 204 126 206 200C206 290 176 380 172 470C176 520 240 540 290 520H350C400 540 464 520 468 470C464 380 434 290 434 200C436 126 414 58 320 58Z",HD),p(MID,H)+gl+both(p("M228 170C216 230 220 280 204 336C214 350 232 346 238 330C240 280 234 230 242 188Z",H))],
 bob:["Bob",p("M320 58C240 54 198 104 204 170C190 200 192 236 206 256C204 292 236 316 268 306H372C404 316 436 292 434 256C448 236 450 200 436 170C442 104 400 54 320 58Z",HD),p(SIDE,H)+gl+both(p("M224 180C200 206 190 250 202 284C212 312 244 312 256 298C238 270 236 230 242 188Z",H)+s("M214 220C206 244 206 264 214 280",HS,5))],
 fringe:["Fringe and long",p("M320 58C226 58 204 126 208 200C208 280 184 350 186 420C200 446 250 446 290 430H350C390 446 440 446 454 420C456 350 432 280 432 200C436 126 414 58 320 58Z",HD),p(FRINGE,H)+gl+both(`<g data-swing="226 200 .4">${p("M226 176C210 250 212 320 190 396C184 436 214 462 236 448C250 400 242 340 244 290C246 250 236 220 244 184Z",H)}${s("M224 260C224 320 214 360 208 410",HS,5)}</g>`)],
 topknot:["Messy top knot",p("M320 60C238 60 208 126 216 204C224 246 250 270 280 280H360C390 270 416 246 424 204C432 126 402 60 320 60Z",HD)+v("hair-topknot",p("M320 84C280 88 262 58 278 36C292 14 350 12 364 36C380 58 360 88 320 84Z",HD),"hat-bucket hat-beanie"),
  p(UP,H)+v("hair-topknot",p("M318 80C284 82 270 58 284 40C300 20 344 20 358 40C370 60 352 82 318 80Z",H)+s("M292 54C304 34 336 32 346 48C340 64 312 66 306 54M280 38C262 34 256 22 262 14M360 40C378 36 382 26 378 16",HS,4.5),"hat-bucket hat-beanie")+gl+both(s("M234 176C224 214 230 246 214 276M240 180C238 206 236 224 242 244",H,5))],
 updo:["Big bun",p("M320 60C238 60 208 126 216 204C224 246 250 270 280 280H360C390 270 416 246 424 204C432 126 402 60 320 60Z",HD)+v("hair-updo",p("M344 96C318 46 356 12 408 20C466 30 480 92 454 134C436 160 404 160 384 140Z",HD)+s("M420 40C446 52 454 84 440 114",HS,6),"hat-bucket hat-beanie"),p(SIDE,H)+gl],
 curls:["Big curls",fuzzy(320,176,118,104,17,40,HD)+`<ellipse cx="320" cy="170" rx="120" ry="106" fill="${HD}"/>`,fuzzy(320,112,82,30,12,25,H)+`<ellipse cx="320" cy="104" rx="84" ry="30" fill="${H}"/>`+both([[222,152,27],[212,190,25],[210,228,24],[222,262,20]].map(([x,y,r])=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${H}"/>`).join("")+s("M206 184a14 14 0 1 1 14 14M262 84a14 14 0 1 1 14 14M214 226a11 11 0 1 1 11 11",HS,5))],
 pixie:["Short",p("M320 60C238 56 206 118 216 190C220 220 232 236 246 240H394C408 236 420 220 424 190C434 118 402 56 320 60Z",HD),p("M288 72C226 80 206 134 228 208C238 196 240 184 246 170C262 172 300 160 322 128C340 156 380 164 396 172C402 184 404 196 412 208C434 134 410 74 344 64C330 58 304 62 288 72Z",H)+gl],
 braid:["Side braid",p("M320 60C230 60 206 126 212 204C220 260 250 290 290 296H370C410 280 428 246 428 204C434 126 410 60 320 60Z",HD),p(SIDE,H)+gl+`<g data-swing="412 230 .5">${p("M396 188C424 214 430 246 422 282L392 278C398 246 392 214 396 188Z",H)}${[0,1,2,3,4].map(i=>`<path fill="${i%2?H:HD}" d="M${408-i*3} ${268+i*36}C${434-i*4} ${274+i*36} ${436-i*4} ${302+i*36} ${406-i*3} ${312+i*36}C${378-i*3} ${302+i*36} ${380-i*3} ${274+i*36} ${408-i*3} ${268+i*36}Z"/>`).join("")}${s("M382 452H406",A,11)}${p("M382 456C378 476 382 490 392 500C404 490 408 474 406 456Z",H)}</g>`]};
// --- clothes ---
const NECK=p("M290 280V346C290 390 350 390 350 346V280Z",S)+p("M290 292C308 320 336 322 350 300V330C334 350 306 346 290 326Z",SH);
const SHORT="clothes-tee clothes-loose clothes-vneck",LONG="clothes-coat clothes-blazer clothes-hoodie clothes-kurta clothes-shirt",OPEN="clothes-coat clothes-blazer";
const plain=`clothes-tee clothes-loose clothes-vneck clothes-hoodie clothes-kurta clothes-shirt`;
const TOPS={
 tee:["T-shirt",p("M262 354C274 408 366 408 378 354L352 340H288Z",JS)+NECK],
 loose:["Loose T-shirt",p("M266 352C282 386 358 386 374 352L352 338H288Z",JS)+p("M290 280V340C292 372 348 372 350 340V280Z",S)+p("M290 292C308 320 336 322 350 300V330C334 350 306 346 290 326Z",SH)],
 vneck:["V-neck top",p("M288 280V350L320 418L352 350V280Z",S)+p("M288 296C306 322 336 322 352 302V336C334 352 304 346 288 324Z",SH)+p("M270 350L288 340L320 418L352 340L370 350L320 438Z",JS)],
 coat:["Coat and roll-neck",p("M246 356H394V640H246Z",T)+p("M290 280V330H350V280Z",S)+p("M282 306C300 316 340 316 358 306L366 362C340 382 300 382 274 362Z",T)+s("M294 322L290 362M308 326L306 368M322 327V370M336 325L338 367M348 321L352 361",TS,3.5)+s("M276 364C300 384 340 384 364 364",TS,4)
  +both(p("M272 348C220 362 178 376 162 420C150 470 146 540 148 640H321V480C300 440 284 400 272 348Z",J))+p("M321 480V640H336V478Z",JS)+both(p("M272 346C258 356 242 366 238 382L262 404L250 418C272 450 300 468 320 486C300 440 284 396 272 346Z",JL)+s("M238 382L262 404L250 418",JS,3.5))+`<circle cx="332" cy="510" r="8" fill="${I}"/><circle cx="332" cy="568" r="8" fill="${I}"/>`],
 blazer:["Open blazer",p("M246 352H394V640H246Z",T)+p("M262 354C274 404 366 404 378 354L352 340H288Z",TS)+NECK
  +both(p("M272 348C220 362 178 376 162 420C150 470 146 540 148 640H286C274 540 262 440 272 348Z",J)+p("M272 344C252 356 236 370 226 392L252 410L238 426C256 460 274 480 284 500C272 440 266 392 272 344Z",JL)+s("M226 392L252 410L238 426",JS,3.5)+s("M196 540H240",JS,5))],
 hoodie:["Hoodie",p("M252 344C236 372 256 418 320 420S404 372 388 344L356 330H284Z",JS)+p("M290 280V346C290 386 350 386 350 346V280Z",S)+p("M290 292C308 320 336 322 350 300V330C334 350 306 346 290 326Z",SH)+both(p("M256 340C234 360 238 402 292 424C304 428 316 424 320 416C296 404 282 380 288 344Z",J)+s("M288 346C282 380 296 404 320 416",JS,4))+both(s("M298 414C296 436 300 452 296 474",T,6))+s("M232 640L250 560H390L408 640",JS,5)],
 kurta:["Kurta",p("M268 352C280 392 306 400 312 404V500H328V404C334 400 360 392 372 352L352 338H288Z",T)+p("M290 280V346C294 374 312 386 320 410C328 386 346 374 350 346V280Z",S)+p("M290 292C308 320 336 322 350 300V330C334 350 306 346 290 326Z",SH)+[430,456,482].map(y=>`<circle cx="320" cy="${y}" r="4.5" fill="${A}"/>`).join("")+s("M272 362C284 396 304 408 306 412V504H334V412C336 408 356 396 368 362",A,3.5)],
 shirt:["Collar shirt",p("M290 280V350L320 392L350 350V280Z",S)+p("M290 292C308 320 336 322 350 300V330C334 350 306 346 290 326Z",SH)+both(p("M286 332C272 340 262 352 260 366L290 404L320 392C304 376 290 356 286 332Z",JL)+s("M260 366L290 404L320 392",JS,3.5))+s("M320 394V640",JS,4)+[424,470,516,562].map(y=>`<circle cx="329" cy="${y}" r="5" fill="${T}"/>`).join("")]};
// --- arms: the sleeve follows the clothes ---
const arm=(up,fore,w=66,hand="",cuff="")=>{const sl=c=>s(up,c,w,`style="stroke-linecap:butt"`)+s(up,c,w);
 return v(SHORT,s(fore,S,44))+v(LONG,s(fore,J,52)+(cuff?v("clothes-coat",s(cuff,T,48,`style="stroke-linecap:butt"`)):""))+s(up,J,w)+v(plain,prints(c=>s(up,c,w)))+v("clothes-hoodie clothes-kurta clothes-shirt",prints(c=>s(fore,c,52)))+hand};
const POSE={
 down:["Arms down",both(v(SHORT,s("M168 500C160 560 160 600 166 660",S,44))+v(LONG,s("M180 432C162 500 156 570 160 660",J,60))+s("M182 430C174 460 170 480 166 500",J,66,`style="stroke-linecap:butt"`)+s("M184 424L182 436",J,62)+v(plain,prints(c=>s("M184 424C174 460 170 480 166 500",c,66,`style="stroke-linecap:butt"`)))+v("clothes-hoodie clothes-kurta clothes-shirt",prints(c=>s("M166 500C160 550 158 600 160 660",c,60,`style="stroke-linecap:butt"`)))+v("clothes-loose",s("M134 496L199 503",JL,17))+s("M206 470C204 520 204 570 208 640",JS,4))],
 crossed:["Arms crossed",(()=>{const R="M462 416C492 458 496 496 482 520",L="M178 416C148 458 144 496 158 520",fr="M474 530C420 546 320 534 226 500",fl="M166 534C250 548 340 518 420 480",sl=(d)=>s(d,JS,76,`transform="translate(0 4)"`)+s(d,J,72)+v(plain,prints(c=>s(d,c,72))),fo=(d,sh)=>s(d,JS,50,`transform="translate(0 7)" opacity=".7"`)+v(SHORT,s(d,S,46))+v(LONG,s(d,J,52))+v("clothes-hoodie clothes-kurta clothes-shirt",prints(c=>s(d,c,52)));
  return sl(R)+fo(fr)+sl(L)+fo(fl)+s("M420 484L458 456M424 490L468 470M426 498L470 486M424 506L462 501",S,15)+s("M428 480L462 462M430 489L466 477M430 498L464 493",SH,2.5)})()],
 sign:["Holds a sign",both(s("M184 432C152 484 132 530 134 560C138 590 178 580 206 540",J,62)+v(plain,prints(c=>s("M184 432C152 484 132 530 134 560",c,62)))+v(SHORT,s("M134 560C138 590 178 580 206 540",S,46))+v("clothes-hoodie clothes-kurta clothes-shirt",prints(c=>s("M134 560C138 590 178 580 200 548",c,62)))+s("M196 552L214 526",S,40))]};
const fing=both(`${[[195,474,40],[192,490,40],[192,506,40],[195,522,34]].map(([x,y,w])=>`<rect x="${x}" y="${y}" width="${w}" height="17" rx="8.5" fill="${S}"/>`).join("")}${s("M202 491H226M202 507H226M202 523H222",SH,2)}`);
// --- hats and things in the hair ---
const HAT={none:["None",""],band:["Headband",s("M232 150C240 84 400 84 408 150",A,17)+s("M244 134C258 92 340 86 372 104",'#fff',4,'opacity=".45"')],
 bucket:["Bucket hat",p("M236 126C238 70 254 38 278 32C304 24 336 24 362 32C386 38 402 70 404 126Z",A)+p("M356 30C388 38 402 70 404 126H372C376 80 370 50 356 30Z","var(--ashade)")+p("M240 108C290 122 350 122 400 108L404 130H236Z","var(--ashade)")+p("M240 120C216 134 196 154 190 172C186 186 204 186 216 180C280 152 360 152 424 180C436 186 454 186 450 172C444 154 424 134 400 120C350 134 290 134 240 120Z",A)],
 beanie:["Beanie",p("M226 142C222 70 266 32 320 32S418 70 414 142Z",A)+s("M262 60C252 84 248 104 248 124M290 44C284 74 282 100 282 124M320 40V124M350 44C356 74 358 100 358 124M378 60C388 84 392 104 392 124","var(--ashade)",4)+`<rect x="218" y="118" width="204" height="36" rx="15" fill="${A}"/>`+s("M224 118C270 110 370 110 416 118","var(--ashade)",4)],
 flower:["Flower",""]};
const EARS={none:["None",""],headset:["Headset",s("M226 186C212 34 428 34 414 186",G,15)+s("M228 226C230 268 246 282 270 285",I,6)+`<rect x="258" y="277" width="28" height="15" rx="7.5" fill="${G}"/><rect x="205" y="172" width="35" height="58" rx="15" fill="${G}"/><rect x="400" y="172" width="35" height="58" rx="15" fill="${G}"/>`],
 hoops:["Hoops",both(`<g data-swing="230 230 1.2"><circle cx="229" cy="248" r="14" fill="none" stroke="${G}" stroke-width="6"/></g>`)],drops:["Drops",both(`<g data-swing="230 226 1.2">${p("M229 232L240 250L229 268L218 250Z",G)}</g>`)]};
const EXTRA={none:["None"],round:["Round glasses"],square:["Square glasses"],necklace:["Necklace"],scarf:["Scarf"]};
const eye=(S1,cx,ir)=>`<g data-v="eyes-full"><g clip-path="url(#c${S1.toLowerCase()})"><rect x="${cx-35}" y="165" width="70" height="80" fill="#fffaf2"/><path d="M${cx-35} 165h70v26h-70z" fill="#dccbc4" id="sh${S1}"/><g id="ir${S1}"><circle r="14" fill="#4a2c1a"/><circle r="8" fill="#160d10" class="pu"/><circle cx="-4.5" cy="-5.5" r="4.4" fill="#fff"/></g></g><path id="lo${S1}" class="l" stroke-width="0"/><path id="up${S1}" class="l" stroke-width="6.5"/></g><ellipse data-v="eyes-dots" id="dot${S1}" fill="${I}"/><path id="br${S1}" class="l" stroke-width="6" style="stroke:var(--hdark)"/>`;
const names={hair:HAIR,clothes:TOPS,print:{plain:["Plain"],stripes:["Stripes"],dots:["Dots"],leaves:["Leaves"],confetti:["Confetti"]},pose:POSE,hat:HAT,ears:EARS,extra:EXTRA,eyes:{full:["Drawn eyes"],dots:["Dot eyes"]}};
for(const k in names)names[k]=Object.fromEntries(Object.entries(names[k]).map(([a,b])=>[a,b[0]]));
const PARTS=Object.fromEntries(Object.entries(names).map(([k,o])=>[k,Object.keys(o)]));
const style=`<style>
:host{display:block;--ink:#2a1626;--skin:#e8a983;--hair:#2c2436;--jacket:#e0713f;--shirt:#fbf3e6;--set:#ffd166;--flower:#f4c95d}
svg{--shade:color-mix(in srgb,var(--skin),#7d1f1c 26%);--shine:color-mix(in srgb,var(--hair),#fff 24%);--hdark:color-mix(in srgb,var(--hair),#120818 34%);--jshade:color-mix(in srgb,var(--jacket),#2a1030 26%);--jlight:color-mix(in srgb,var(--jacket),#fff 20%);--sshade:color-mix(in srgb,var(--shirt),#2a1030 24%);--ashade:color-mix(in srgb,var(--flower),#2a1030 26%);display:block;width:100%;height:auto;overflow:hidden;touch-action:manipulation}
[data-v]{display:none}[data-v].on{display:inline}.l{fill:none;stroke:var(--ink);stroke-linecap:round;stroke-linejoin:round}
.hit{cursor:pointer;outline:none}.ring{fill:none}.hit:focus-visible .ring{stroke:#2463eb;stroke-width:5}
#mark{opacity:.8}:host([still]) #wave{display:none}:host([plain]) #mark{display:none}
#wave rect{fill:var(--wave,var(--w,#ffd9a0));transition:fill .4s}
</style>`;
const each=(slot,O,i)=>Object.entries(O).map(([k,a])=>a[i]?v(slot+"-"+k,a[i]):"").join("");
const art=()=>`${style}<svg viewBox="-70 5 807 605" role="group" aria-labelledby="t"><title id="t">Character</title><defs><clipPath id="cl"><path id="clL"/></clipPath><clipPath id="cr"><path id="clR"/></clipPath><clipPath id="cm"><path id="clM"/></clipPath><clipPath id="cf"><path d="${FACE}"/></clipPath>${Object.values(PATS).join("")}</defs>
<g id="wave"></g><g id="all"><g id="hairB">${each("hair",HAIR,1)}</g><g id="body">${v(plain,p(TORSO,J)+prints(f=>p(TORSO,f)))+each("clothes",TOPS,1)+v("extra-necklace",s("M282 350C290 432 350 432 358 350",G,4)+`<circle cx="320" cy="414" r="8" fill="${G}"/>`)+v("extra-scarf",p("M276 316C300 334 340 334 364 316C382 332 386 356 374 374C340 392 300 392 266 374C254 356 258 332 276 316Z",A)+p("M340 376L388 370L400 470L352 474Z",A)+s("M272 350C300 366 340 366 370 348M366 384L374 462","var(--ashade)",5))+each("pose",POSE,1)}</g>
<g id="head"><g id="face">${both(p("M240 188C222 178 214 194 220 212C224 228 236 234 246 226Z",S)+p("M236 196C228 194 226 204 230 214L240 212Z",SH))}${p(FACE,S)}<g clip-path="url(#cf)">${p("M230 90V176C262 166 290 150 304 118C330 150 380 164 412 172V90Z",SH,'opacity=".55"')}</g></g><g id="hit-face" class="hit" tabindex="0" role="button" aria-label="Tap the face"><ellipse class="ring" cx="320" cy="200" rx="92" ry="112" pointer-events="all"/></g>
<g id="feat" pointer-events="none"><g id="cheeks" fill="#ee6a55"><ellipse cx="262" cy="240" rx="20" ry="13"/><ellipse cx="378" cy="240" rx="20" ry="13"/></g>${eye("L",285)}${eye("R",355)}<path fill="${SH}" d="M314 224C316 236 330 236 330 226C326 230 318 230 314 224Z" id="nose"/><g fill="#fff" fill-opacity=".14" stroke="${I}" stroke-width="5"><g data-v="extra-round"><circle cx="284" cy="206" r="31"/><circle cx="356" cy="206" r="31"/><path fill="none" d="M315 202Q320 197 325 202M253 202L234 196M387 202L406 196"/></g><g data-v="extra-square"><rect x="251" y="182" width="63" height="50" rx="11"/><rect x="326" y="182" width="63" height="50" rx="11"/><path fill="none" d="M314 200Q320 195 326 200M251 198L234 193M389 198L406 193"/></g></g>
<path id="lips" fill="#cf5148"/><path id="mBg" fill="#5e1626"/><g clip-path="url(#cm)"><ellipse id="tongue" rx="19" ry="13" fill="#e8705f"/><rect id="teeth" height="9" rx="3" fill="#fffaf0"/></g><path id="mLn" class="l" stroke-width="2.5" style="stroke:#8f2a30"/></g>
<g id="hairF" pointer-events="none">${each("hair",HAIR,2)}<g id="hats">${each("hat",HAT,1)}</g></g>
<g id="hit-headset" class="hit" tabindex="0" role="button" aria-label="Tap the ears">${each("ears",EARS,1)}<circle id="led" cx="222" cy="201" r="6" fill="#bfe9df" data-v="ears-headset"/><g data-v="ears-headset ears-hoops ears-drops"><rect class="ring" x="200" y="172" width="44" height="98" rx="16" pointer-events="all"/></g></g>
<g id="hit-flower" data-v="hat-flower" class="hit" tabindex="0" role="button" aria-label="Spin the flower"><circle class="ring" r="40" pointer-events="all"/><g id="flower">${[0,72,144,216,288].map(a=>`<ellipse cy="-21" rx="14" ry="19" fill="${A}" transform="rotate(${a})"/>`).join("")}<circle r="11" fill="#7a3b12"/></g></g></g>
<g data-v="pose-sign"><path fill="#00000022" d="M211 435H445V581H211Z"/><rect x="206" y="428" width="228" height="146" rx="10" fill="#fffaf0"/><rect x="216" y="438" width="208" height="126" rx="5" fill="none" stroke="${A}" stroke-width="4"/><text id="sign" x="320" y="506" text-anchor="middle" dominant-baseline="middle" font-family="Plus Jakarta Sans,system-ui,sans-serif" font-weight="800" fill="${I}">Hello!</text>${fing}</g></g><text id="mark" x="726" y="598" text-anchor="end" font-family="system-ui,sans-serif" font-size="17" font-weight="600" fill="#0f0f10" stroke="#fff" stroke-width="4" stroke-linejoin="round" paint-order="stroke">Made with ARCHLOOM</text></svg>`;;

// ==== the movement ====
const N = 27; // wave bars on each side
const STATES = ["idle", "listening", "thinking", "speaking"];
// Each pose only lists what differs from REST.
const REST = { browL: 0, browR: 0, sad: 0, open: 1, squint: 0, smile: .35, wide: 1, roll: 0, nod: 0, lean: 0, cheek: .35, jaw: 0, side: 0, pupil: 1 };
const EMOTION = {
  neutral: {},
  happy: { browL: 7, browR: 7, open: 1.12, squint: .5, smile: 1, wide: 1.2, cheek: 1, roll: 4, jaw: .34 },
  curious: { browL: 2, browR: 11, open: 1.1, smile: .3, wide: .8, roll: 9, lean: .05, pupil: 1.12 },
  confused: { browL: -6, browR: 9, sad: .25, open: .85, squint: .25, smile: -.45, wide: .75, roll: -8, side: 6, cheek: .1 },
  impressed: { browL: 8, browR: 8, open: 1.14, smile: .8, wide: .95, nod: -4, cheek: .7, jaw: .3, pupil: 1.2 },
  sorry: { browL: 3, browR: 3, sad: 1, open: .84, smile: -.55, wide: .8, roll: -5, nod: 7, cheek: .15 },
  surprised: { browL: 10, browR: 10, open: 1.3, smile: .05, wide: .55, nod: -7, jaw: .62, pupil: .72, cheek: .3 },
};
const STATE = { // added on top of the emotion
  idle: {}, listening: { lean: .05, roll: 5, browL: 4, browR: 4, open: .05 },
  thinking: { roll: -7, browR: 6, side: 7, wide: -.3, smile: -.15 }, speaking: { lean: .015 },
};
const WAVE = { neutral: "#ffd9a0", happy: "#ffc53d", curious: "#8fe3d0", confused: "#c9b8ff", impressed: "#ffb38a", sorry: "#9cc7f5", surprised: "#ff9db0" };
const COLOURS = { skin: "--skin", hairColor: "--hair", top: "--jacket", trim: "--shirt", headset: "--set", accent: "--flower" };
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), f = n => n.toFixed(1);

// --- lip sync: read the vowel shapes out of a whole sound file ---
const decode = async s => {
  if (s instanceof AudioBuffer) return s;
  const bytes = await (typeof s === "string" ? await fetch(s) : s).arrayBuffer();
  return new OfflineAudioContext(1, 1, 44100).decodeAudioData(bytes);
};
const RATE = 11025, FPS = 50, scale99 = v => Math.round(clamp(v) * 99), median = a => [...a].sort((x, y) => x - y)[a.length >> 1] ?? 0;
async function analyse(sound, { moods = true } = {}) {
  const buf = await decode(sound), off = new OfflineAudioContext(1, Math.max(1, Math.ceil(buf.duration * RATE)), RATE), src = off.createBufferSource();
  src.buffer = buf; src.connect(off.destination); src.start();
  const x = (await off.startRendering()).getChannelData(0), W = 330, P = 12, n = Math.ceil(buf.duration * FPS), F = [];
  for (let i = 0; i < n; i++) {
    const s = Math.round(i / FPS * RATE - W / 2), w = new Float32Array(W); let e = 0, zc = 0;
    for (let j = 0; j < W; j++) { const a = x[s + j] || 0, b = x[s + j - 1] || 0; e += a * a; if (a * b < 0) zc++; w[j] = (a - .95 * b) * (.54 - .46 * Math.cos(2 * Math.PI * j / W)); }
    F.push({ s, rms: Math.sqrt(e / W), zc: zc / W, w });
  }
  const loud = [...F].map(q => q.rms).sort((a, b) => a - b)[Math.floor(n * .93)] || 1, floor = Math.max(.004, loud * .07);
  for (const q of F) {
    q.lv = q.rms < floor ? 0 : clamp(q.rms / loud); q.voiced = q.lv > .1 && q.zc < .3; q.f1 = q.f2 = 0; q.f0 = 0;
    if (!q.voiced) continue;
    // linear prediction: the shape of the mouth as a filter
    const R = Array.from({ length: P + 1 }, (_, k) => { let r = 0; for (let j = k; j < W; j++) r += q.w[j] * q.w[j - k]; return r; });
    let A = [1], E = R[0] * 1.0001 + 1e-12;
    for (let k = 1; k <= P; k++) { let g = R[k]; for (let j = 1; j < k; j++) g += A[j] * R[k - j]; g = -g / E; const B = A.slice(); for (let j = 1; j < k; j++) B[j] = A[j] + g * A[k - j]; B[k] = g; A = B; E *= 1 - g * g; }
    const pk = []; let p1 = 0, p2 = 0, low = 0, high = 0;
    for (let hz = 200; hz < 3600; hz += 25) { let re = 0, im = 0; const o = 2 * Math.PI * hz / RATE; for (let j = 0; j <= P; j++) { re += A[j] * Math.cos(o * j); im -= A[j] * Math.sin(o * j); } const m = 1 / (re * re + im * im); if (hz < 600) low += m; else high += m; if (p1 > p2 && p1 >= m) pk.push(hz - 25); p2 = p1; p1 = m; }
    q.hi = high / (low + high); q.shut = pk[0] < 285 && q.hi < .13; // humming through closed lips: m, n
    if (pk[0] < 285 && q.hi > .3 && pk[1] < 1100) pk.shift(); // that peak was the pitch, not the mouth
    q.f1 = pk.find(h => h < 1100) ?? 450; q.f2 = pk.find(h => h > Math.max(750, q.f1 + 200)) ?? 1500;
    if (!moods) continue; // the pitch is most of the work, and only the moods use it
    // pitch, for the mood
    let best = 0, lag = 0, zero = 1e-9; for (let j = 0; j < W; j++) zero += (x[q.s + j] || 0) ** 2;
    for (let L = Math.floor(RATE / 420); L < RATE / 75; L++) { let c = 0, z = 1e-9; for (let j = 0; j < W; j++) { const b = x[q.s + j + L] || 0; c += (x[q.s + j] || 0) * b; z += b * b; } c /= Math.sqrt(zero * z); if (c > best + .02) { best = c; lag = L; } }
    if (best > .6) q.f0 = RATE / lag;
  }
  const sm = g => F.map((_, i) => ((g(F[i - 1] ?? F[i]) + 2 * g(F[i]) + g(F[i + 1] ?? F[i])) / 4));
  for (const q of F) {
    q.hiss = q.lv > .03 && q.zc >= .3 ? 1 : 0;
    q.open = q.voiced && !q.shut ? clamp((q.lv - .1) / .5) ** .7 * (.3 + .7 * clamp((q.f1 - 320) / 480)) : 0;
    q.wide = q.voiced && !q.shut ? clamp((q.f2 - 900) / 1300) : .6;
  }
  return { fps: FPS, seconds: +buf.duration.toFixed(2), level: sm(q => q.lv).map(scale99), open: sm(q => q.open).map(scale99), wide: sm(q => q.wide).map(scale99), hiss: sm(q => q.hiss).map(scale99), moods: moods ? moodsOf(F) : [] };
}
// Simple rules on pitch, loudness and rise. Sound alone can't tell the meaning of the words.
function moodsOf(F) {
  const say = []; let from = -1, quiet = 0;
  F.forEach((q, i) => { if (q.lv > .08) { if (from < 0) from = i; quiet = 0; } else if (from >= 0 && ++quiet > 13) { say.push([from, i - quiet]); from = -1; } });
  if (from >= 0) say.push([from, F.length - 1]);
  const all = F.filter(q => q.f0), mid = median(all.map(q => q.f0)) || 180, avg = median(all.map(q => q.lv)) || .5, st = h => 12 * Math.log2(h / mid);
  return say.filter(([a, b]) => b - a > 8).map(([a, b]) => {
    const v = F.slice(a, b + 1).filter(q => q.f0), p = st(median(v.map(q => q.f0)) || mid), l = median(v.map(q => q.lv)) / avg;
    const h = v.map(q => st(q.f0)).sort((x, y) => x - y), span = (h[Math.floor(h.length * .9)] ?? 0) - (h[Math.floor(h.length * .1)] ?? 0);
    const tail = v.slice(-7), rise = st(median(tail.slice(-4).map(q => q.f0)) || mid) - p;
    const emotion = rise > 3.2 ? "curious" : p > 2.2 && b - a < 45 ? "surprised" : p > 1 || (p > 0 && span > 13) ? "happy" : p < -2 && l < 1.05 && b - a > 25 ? "sorry" : "neutral";
    return { t: +(a / FPS).toFixed(2), emotion, pitch: +p.toFixed(1), span: +span.toFixed(1), rise: +rise.toFixed(1) };
  });
}

class ArchloomCharacter extends HTMLElement {
  static observedAttributes = ["state", "emotion", "look"];
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this.p = { ...REST }; this.v = {}; for (const k in REST) this.v[k] = 0;
    this.eye = { x: 0, y: 0, tx: 0, ty: 0, until: 0 }; this.hist = new Float32Array(N * 2 + 2);
    this._level = 0; this._tone = .5; this._hiss = this.hiss = 0; this.mouth = 0; this.tone = .5; this.lid = 0; this.blinkAt = 1200; this.glanceAt = 2500; this.spin = 0; this.spinV = 0; this.peak = .12; this.clock = 0;
    this.draw(); this.look = {};
    this.addEventListener("pointerenter", () => this.hover = 1); this.addEventListener("pointerleave", () => this.hover = 0);
    this._move = e => this.lookAt(e.clientX, e.clientY);
  }
  draw() {
    this.shadowRoot.innerHTML = art();
    this.swings = [...this.shadowRoot.querySelectorAll("[data-swing]")].map(e => { const [x, y, k = 1] = e.dataset.swing.split(" ").map(Number); return { e, x, y, k, a: 0, v: 0 }; });
    this.$ = {}; for (const e of this.shadowRoot.querySelectorAll("[id]")) this.$[e.id] = e;
    this.$.wave.innerHTML = Array.from({ length: N * 2 }, () => `<rect width="6" rx="3"/>`).join("");
    this.bars = [...this.$.wave.children]; this.pupils = this.shadowRoot.querySelectorAll(".pu");
    for (const [part, id] of [["face", "hit-face"], ["hat", "hit-flower"], ["ears", "hit-headset"]]) {
      const h = this.$[id], go = () => this.poke(part);
      h.addEventListener("click", go);
      h.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
    }
    this.$["hit-flower"].addEventListener("pointerenter", () => this.spinV += 160);
  }
  connectedCallback() {
    this.calm = matchMedia("(prefers-reduced-motion: reduce)");
    if (this.hasAttribute("still")) { // a picture: drawn once, no loop, no pointer, no focus
      this.blinkAt = this.glanceAt = Infinity; for (let i = 0; i < 3; i++) this.tick(.01);
      this.shadowRoot.querySelectorAll("[tabindex]").forEach(e => e.removeAttribute("tabindex")); return;
    }
    addEventListener("pointermove", this._move, { passive: true });
    let last = performance.now();
    const loop = now => { this.raf = requestAnimationFrame(loop); this.tick(Math.min(.05, (now - last) / 1000)); last = now; };
    this.raf = requestAnimationFrame(loop);
  }
  disconnectedCallback() { cancelAnimationFrame(this.raf); removeEventListener("pointermove", this._move); this.stop(); }
  get look() { return this._look; }
  set look(want) { // checked: unknown parts and bad colours fall back, so any settings can be passed in safely
    if (typeof want === "string") try { want = JSON.parse(want); } catch { want = {}; }
    const w = want && typeof want === "object" ? want : {}, l = this._look = {}, on = new Set();
    for (const [k, list] of Object.entries(PARTS)) on.add(k + "-" + (l[k] = list.includes(w[k]) ? w[k] : list[0]));
    for (const e of this.shadowRoot.querySelectorAll("[data-v]")) e.classList.toggle("on", e.dataset.v.split(" ").some(v => on.has(v)) && !(e.dataset.not ?? "").split(" ").some(v => on.has(v)));
    for (const [k, css] of Object.entries(COLOURS)) { if (typeof w[k] === "string" && CSS.supports("color", w[k])) this.style.setProperty(css, l[k] = w[k]); else this.style.removeProperty(css); }
    const t = l.sign = typeof w.sign === "string" && w.sign.trim() ? w.sign.trim().slice(0, 16) : "Hello!";
    this.$.sign.textContent = t; this.$.sign.setAttribute("font-size", Math.min(48, 238 / t.length).toFixed(0));
  }
  attributeChangedCallback(name, old, now) {
    if (name === "look") { this.look = now ?? {}; return; }
    if (name === "state" && old !== now) this.dispatchEvent(new CustomEvent("statechange", { detail: { state: this.state } }));
    if (this.$) this.$.t.textContent = `Character, ${this.state}, ${this.emotion}`;
  }
  get state() { const s = this.getAttribute("state"); return STATES.includes(s) ? s : "idle"; }
  set state(s) { this.setAttribute("state", s); }
  get emotion() { const e = this.getAttribute("emotion"); return EMOTION[e] ? e : "neutral"; }
  set emotion(e) { clearTimeout(this.back); this.setAttribute("emotion", e); }
  get level() { return this._level; }
  set level(v) { this._level = clamp(+v || 0); }

  lookAt(x, y) {
    const r = this.getBoundingClientRect(), d = Math.max(r.width, 1) * .55;
    this.eye.tx = clamp((x - r.left - r.width * .483) / d, -1, 1); this.eye.ty = clamp((y - r.top - r.height * .332) / d, -1, 1);
    this.eye.until = this.clock + 2500;
  }
  react(emotion, ms = 1600) {
    if (this.back === undefined || !this.reacting) this.home = this.emotion;
    this.emotion = emotion; this.reacting = true;
    this.back = setTimeout(() => { this.reacting = false; this.emotion = this.home; }, ms);
  }
  poke(part) {
    if (!this.dispatchEvent(new CustomEvent("poke", { detail: { part }, cancelable: true }))) return;
    if (part === "hat") { this.spinV += 900; this.react("happy"); }
    else if (part === "face") { this.v.nod -= 90; this.react("surprised", 700); setTimeout(() => this.react("happy", 1300), 700); }
    else if (this.state === "listening") this.stop(); else this.state = "listening";
  }
  // --- sound ---
  audio() { this.ctx ??= new AudioContext(); if (this.ctx.state === "suspended") this.ctx.resume(); return this.ctx; }
  async play(sound, { track, moods } = {}) {
    this.hush();
    const run = this.run = {}, ctx = this.audio(), buf = await decode(sound);
    track ??= await analyse(buf);
    if (this.run !== run) return;
    const src = this.voice = ctx.createBufferSource(); src.buffer = buf; src.connect(ctx.destination);
    this.track = track; this.moods = moods ?? track.moods; this.mood = -1; this.home = this.emotion;
    this.t0 = ctx.currentTime + .06; src.start(this.t0); this.state = "speaking";
    await new Promise(ok => src.onended = ok);
    if (this.voice === src) { const h = this.home; this.stop(); this.emotion = h; }
  }
  follow() {
    const k = this.track, t = this.ctx.currentTime - (this.ctx.outputLatency || 0) - this.t0, i = Math.round((t + .05) * k.fps); // lips lead the sound a little
    const at = a => (a[i] ?? 0) / 99;
    this._level = at(k.level); this.jaw = at(k.open); this._tone = i in k.wide ? at(k.wide) : .5; this._hiss = at(k.hiss);
    let m = -1; this.moods.forEach((q, n) => { if (q.t <= t + .15) m = n; });
    if (m !== this.mood && m >= 0) { this.mood = m; this.emotion = this.moods[m].emotion; }
  }
  stop() { this.hush(); this.state = "idle"; }
  hush() {
    this.run = null; this._level = 0;
    if (this.voice) { const v = this.voice; this.voice = null; try { v.stop(); } catch { /* it had already ended */ } }
    this.track = null; this.jaw = undefined; this._hiss = 0;
  }

  // --- one frame ---
  tick(dt) {
    const T = this.clock += dt * 1000, t = T / 1000, $ = this.$, st = this.state, em = this.emotion, L = this.eye, calm = this.calm.matches ? 0 : 1;
    if (this.track) this.follow();
    const lv = this._level, talk = st === "speaking";
    // mouth opens fast, closes slower
    const want = !talk ? 0 : this.jaw ?? lv;
    this.mouth += (want - this.mouth) * (1 - Math.exp(-dt * (this.jaw !== undefined ? 45 : want > this.mouth ? 38 : 20)));
    this.tone += (this._tone - this.tone) * (1 - Math.exp(-dt * 22)); this.hiss += ((talk ? this._hiss : 0) - this.hiss) * (1 - Math.exp(-dt * 40));

    const goal = { ...REST, ...EMOTION[em] }; for (const k in STATE[st]) goal[k] += STATE[st][k];
    if (this.hover && st === "idle") { goal.browL += 4; goal.browR += 4; goal.smile = Math.max(goal.smile, .55); }
    if (st === "thinking") goal.roll += Math.sin(t * 1.3) * 2;
    if (st === "listening") goal.nod += lv * 5;
    if (talk) { goal.browL += lv * 5; goal.browR += lv * 5; goal.nod -= this.mouth * 4; goal.roll += Math.sin(t * 2.1) * 2.2 * calm; goal.jaw *= .3; }
    // springs: every pose blends into the next one, from wherever it is
    const P = this.p, V = this.v, n = Math.ceil(dt / .008);
    for (let i = 0; i < n; i++) for (const k in P) { const h = dt / n; V[k] += ((goal[k] - P[k]) * 170 - V[k] * (k === "nod" || k === "roll" ? 15 : 21)) * h; P[k] += V[k] * h; }

    // gaze: pointer first, else small random glances
    if (st === "thinking") { L.tx = Math.sin(t * .9) > 0 ? .55 : -.45; L.ty = -.8; L.until = 0; }
    else if (T > L.until && T > this.glanceAt) { const away = Math.random() < .4; L.tx = away ? Math.random() * 1.2 - .6 : 0; L.ty = away ? Math.random() * .6 - .3 : 0; this.glanceAt = T + 900 + Math.random() * 2600; }
    const g = 1 - Math.exp(-dt * 11); L.x += (L.tx - L.x) * g; L.y += (L.ty - L.y) * g;
    // blink, sometimes twice
    if (T > this.blinkAt) { this.blink = T; this.blinkAt = T + (Math.random() < .18 ? 260 : 1800 + Math.random() * 3200); }
    const b = (T - (this.blink ?? -1e9)) / 170; this.lid = b < 1 ? Math.sin(b * Math.PI) : 0;

    // body and head move on different clocks, so the idle never looks looped
    const br = Math.sin(t * 1.9) * calm, sway = (Math.sin(t * .73) + Math.sin(t * .41 + 2)) * calm, x = L.x, y = L.y;
    const sc = 1 + P.lean, bob = br * 1.6 + P.nod;
    $.all.setAttribute("transform", `translate(320 480) scale(${sc.toFixed(4)}) translate(-320 -480)`);
    $.body.setAttribute("transform", `translate(${f(sway * .8)} ${f(-br * 1.4)}) rotate(${f(-P.roll * .12)} 320 480)`);
    const rot = `rotate(${(P.roll + sway * .8 + x * 2.5).toFixed(2)} 320 310)`;
    $.head.setAttribute("transform", `translate(${f(x * 5 + sway)} ${f(y * 3 + bob)}) ${rot}`);
    $.hairB.setAttribute("transform", `translate(${f(x * 1 + sway)} ${f(y + bob * .8)}) ${rot}`);
    $.feat.setAttribute("transform", `translate(${f(x * 9)} ${f(y * 7)})`);
    $.hairF.setAttribute("transform", `translate(${f(x * 3)} ${f(y * 2)})`);
    $["hit-flower"].setAttribute("transform", `translate(${f(392 + x * 5)} ${f(112 + y * 3)})`);
    this.spinV *= Math.exp(-dt * 2.2); this.spin += this.spinV * dt; $.flower.setAttribute("transform", `rotate(${f(this.spin + sway * 3)})`);
    $.nose.setAttribute("transform", `translate(${f(x * 3)} ${f(y * 2)})`);
    $.cheeks.setAttribute("opacity", clamp(P.cheek * .5).toFixed(2));

    // things that hang swing behind the head
    const pull = P.roll + x * 2 + sway; this.pull ??= pull; const jerk = (pull - this.pull) / Math.max(dt, .001); this.pull = pull;
    for (const q of this.swings) { for (let i = 0; i < 4; i++) { const h = dt / 4; q.v += (-q.a * 38 - q.v * 3.2 - jerk * q.k * 2.2 + this.spinV * q.k * .75) * h; q.a += q.v * h; } q.e.setAttribute("transform", `rotate(${f(clamp(q.a, -16, 16) + sway * q.k * .7)} ${q.x} ${q.y})`); }
    // eyes
    const open = clamp(P.open * (1 - this.lid), 0, 1.35);
    for (const [s, cx, brow] of [["L", 285, P.browL], ["R", 355, P.browR]]) {
      const o = s === "L" ? 1 : -1, lx = cx - 23, rx = cx + 23, my = 206, top = my - 34 * open + P.sad * 2, low = my + (24 - 34 * P.squint) * clamp(open * 1.6);
      const base = my + 3 * (1 - open) - P.squint * 3, lo2 = Math.max(low, top + 3);
      const inUp = P.sad * 5 * o, up = `M${lx} ${f(base + inUp)}C${lx + 5} ${f(top)} ${rx - 5} ${f(top)} ${rx} ${f(base - inUp)}`;
      $["cl" + s].setAttribute("d", `${up}C${rx - 6} ${f(lo2)} ${lx + 6} ${f(lo2)} ${lx} ${f(base + inUp)}Z`);
      $["up" + s].setAttribute("d", up + (s === "L" ? `M${lx} ${f(base + inUp)}l-6 -4` : `M${rx} ${f(base - inUp)}l6 -4`));
      $["lo" + s].setAttribute("d", `M${lx + 5} ${f(base + (lo2 - base) * .45)}C${lx + 12} ${f(base + (lo2 - base) * .8)} ${rx - 12} ${f(base + (lo2 - base) * .8)} ${rx - 5} ${f(base + (lo2 - base) * .45)}`);
      $["lo" + s].setAttribute("opacity", open > .3 ? 1 : 0);
      $["ir" + s].setAttribute("transform", `translate(${f(cx + x * 9 + o * 1.5)} ${f(200 + y * 8)})`);
      $["sh" + s].setAttribute("transform", `translate(0 ${f(top + 34 - my)})`);
      { const d = $["dot" + s], a = Math.min(1.2, open) * (1 - P.squint * .45); d.setAttribute("cx", f(cx + x * 7)); d.setAttribute("cy", f(204 + y * 6 + (1 - Math.min(1, a)) * 3)); d.setAttribute("ry", f(Math.max(1.6, 11.5 * a))); d.setAttribute("rx", f(7.5 + 2.5 * (1 - Math.min(1, a)))); }
      const by = 166 - brow, inn = by - P.sad * 9 + 2, out = by + P.sad * 7 + 3, [a, z] = s === "L" ? [out, inn] : [inn, out];
      $["br" + s].setAttribute("d", `M${cx - 22} ${f(a)}Q${cx - o * 4} ${f(by - 9)} ${cx + 21} ${f(z)}`);
    }
    for (const q of this.pupils) q.setAttribute("r", f(7.5 * P.pupil));

    // mouth: loudness opens it, tone makes it round or wide
    const jaw = clamp(Math.max(P.jaw, this.mouth, this.hiss * .2)), w = 28 * P.wide * (1 + (this.tone - .5) * .85 * Math.min(1, this.mouth * 3)), cx = 320 + P.side, cy = 259;
    const c = P.smile * 9, h = jaw * 30, lx = cx - w, rx = cx + w, ey = cy - c * .7;
    const U = `M${f(lx)} ${f(ey)}C${f(lx + w * .55)} ${f(cy + c * .75 - h * .22)} ${f(rx - w * .55)} ${f(cy + c * .75 - h * .22)} ${f(rx)} ${f(ey)}`;
    const D = `C${f(rx - w * .22)} ${f(cy + c * .75 + h * 1.15)} ${f(lx + w * .22)} ${f(cy + c * .75 + h * 1.15)} ${f(lx)} ${f(ey)}`;
    $.mBg.setAttribute("d", U + D + "Z"); $.clM.setAttribute("d", U + D + "Z"); $.mLn.setAttribute("d", jaw > .04 ? U + D + "Z" : U);
    { const m = cy + c * .75, t = m - h * .22; $.lips.setAttribute("d", `M${f(lx - 4)} ${f(ey)}C${f(cx - w * .6)} ${f(t - 8)} ${f(cx - w * .25)} ${f(t - 12)} ${f(cx)} ${f(t - 7)}C${f(cx + w * .25)} ${f(t - 12)} ${f(cx + w * .6)} ${f(t - 8)} ${f(rx + 4)} ${f(ey)}C${f(rx - w * .3)} ${f(m + h * 1.15 + 14)} ${f(lx + w * .3)} ${f(m + h * 1.15 + 14)} ${f(lx - 4)} ${f(ey)}Z`); }
    $.tongue.setAttribute("cx", f(cx)); $.tongue.setAttribute("cy", f(cy + c * .5 + h * .95 + 5));
    $.teeth.setAttribute("x", f(cx - w * .7)); $.teeth.setAttribute("width", f(w * 1.4)); $.teeth.setAttribute("y", f(cy + c * .55 - h * .2 - 5)); $.teeth.setAttribute("height", f(9 + this.hiss * 9));

    // headset light, wave
    $.led.setAttribute("fill", st === "listening" ? "#7dff9b" : st === "thinking" ? (Math.sin(t * 7) > 0 ? "#ffd25e" : "#7a6a3a") : talk ? "#ff8b6b" : "#bfe9df");
    const H = this.hist; this.acc = (this.acc ?? 0) + dt;
    while (this.acc > .022) { this.acc -= .022; H.copyWithin(1, 0); H[0] = st === "idle" ? 0 : lv; } // newest sound sits next to her head
    this.$.wave.style.setProperty("--w", WAVE[em]);
    for (let i = 0; i < N; i++) {
      const q = this.acc / .022, a = i ? H[i - 1] * q + H[i] * (1 - q) : H[0], fade = 1 - (i / N) ** 2 * .75;
      const rest = st === "thinking" ? 10 + 16 * Math.max(0, Math.sin(t * 5 - i * .55)) : 6 + 3 * Math.sin(t * 2 - i * .5) * calm;
      const hh = rest + a * 190 * fade * (.72 + .28 * Math.sin(i * 2.4)), y0 = 222 - hh / 2;
      for (const s of [0, 1]) { const r = this.bars[i * 2 + s]; r.setAttribute("x", s ? 409 + i * 9 : 225 - i * 9); r.setAttribute("y", f(y0)); r.setAttribute("height", f(hh)); r.setAttribute("opacity", (.95 * fade).toFixed(2)); }
    }
  }
}
ArchloomCharacter.analyse = analyse; ArchloomCharacter.parts = PARTS;
if (!customElements.get("archloom-character")) customElements.define("archloom-character", ArchloomCharacter);
})();
