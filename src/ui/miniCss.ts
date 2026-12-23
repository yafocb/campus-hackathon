// 역할 고르기 게임의 스타일. 포크(khgood611-commits/campus-hackathon, design/mogak-landing, 8c7587a)의
// <template id="mogak-fate-theme"> / <template id="astral-v8">에서 그대로 옮겼다. 그림 URL만 끼워 넣는다.
// shadow DOM 안에서만 쓰여서 우리 화면의 클래스와 섞이지 않는다.

export interface MiniUrls {
  joker: string
  atlas: string
  hand: string
  art: string
  back: string
}

export const fateCss = (u: MiniUrls): string => `.ft-scene,.ft-help{--gold:#edce8d;color:#f8edd9;font:15px/1.5 system-ui,sans-serif}
.overlay.ft-scene{position:fixed;inset:0;display:grid;place-items:center;overflow:auto;padding:10px;background:radial-gradient(ellipse at 50% 42%,#551a22bb,#09070beb 78%);backdrop-filter:blur(12px);z-index:100}
.ft-scene *{box-sizing:border-box}
.ft-panel,.ft-help{background:radial-gradient(ellipse at 50% 45%,#481f28 0,#211219 54%,#100e13 95%);border:1px solid #af8756;border-radius:18px;box-shadow:inset 0 0 0 5px #160f14,inset 0 0 0 6px #ad81443d,0 24px 80px #000b}
.ft-panel{width:min(840px,calc(100vw - 20px));padding:clamp(14px,3vw,32px);text-align:center;overflow:hidden;margin:auto}
.ft-panel header,.ft-panel footer,.ft-order{display:flex;align-items:center;justify-content:center;gap:10px}
.ft-panel header{justify-content:space-between;color:#d3ad75;font:13px Georgia,serif;letter-spacing:.14em}
.ft-panel button,.ft-help button{cursor:pointer;color:inherit;font:inherit;background:none;border:none;padding:0;touch-action:manipulation}
.ft-panel header button{font:21px Georgia;width:36px;height:36px;border:1px solid #be935f55;border-radius:50%;color:#e5c791}
.ft-panel h1{font:700 clamp(21px,3vw,34px)/1.3 'Noto Serif KR',Batang,serif;color:#f7e1b3;margin:8px 0;overflow-wrap:anywhere}
.ft-panel p{margin:4px auto 12px;color:#d8c6bd;font-size:14px;word-break:keep-all}
.ft-panel main{position:relative;display:grid;place-items:center;gap:10px;min-width:0;padding:12px 0}
.ft-panel footer{min-height:48px;margin-top:10px;font-size:14px;color:#dbc39e}
.ft-panel .ft-btn,.ft-help .ft-btn{padding:12px 25px;color:#24160d;background:linear-gradient(#f9dfaa,#c39a5b);font-size:15px;font-weight:700;border-radius:8px;border:1px solid #f8d69e;box-shadow:0 5px 22px #08050777,inset 0 0 0 3px #6e482533}
.ft-panel .quiet{background:#160e1599;color:#e5cfa7;border-color:#be935f77}
.ft-panel button:focus-visible,.ft-panel button:hover:enabled{outline:2px solid #efcb84;outline-offset:2px;filter:brightness(1.13)}
.ft-order{flex-wrap:wrap;gap:5px}.ft-order span{padding:5px 10px;color:#d9c7bb;font-size:12px;background:#160d1299;border:1px solid #b08a6033;border-radius:6px;overflow-wrap:anywhere}.ft-order .active{color:#ffe8af;border-color:#c49b60;background:#79513255}.ft-order b{color:#ffd88c}
.ft-back,.ft-front{position:absolute;inset:0;display:grid;place-items:center;overflow:hidden;border-radius:6%;background:#100f14;border:1px solid #c29759;box-shadow:inset 0 0 0 3px #100e13,inset 0 0 0 4px #a3753d,0 7px 15px #0008;backface-visibility:visible;-webkit-backface-visibility:visible}
.ft-back{background:repeating-linear-gradient(45deg,#af794120 0 1px,transparent 1px 7px),repeating-linear-gradient(-45deg,#af794120 0 1px,transparent 1px 7px),radial-gradient(#0c090c,#36121b)}
.ft-back:before,.ft-front:not(.ft-joker):before{content:'';position:absolute;inset:7%;border:1px solid #b48446;border-radius:40% 8%;box-shadow:0 0 0 2px #180e12,0 0 0 3px #9a693693}
.ft-back:after{content:'';position:absolute;inset:7%;border:1px solid #cfa36399;border-radius:8% 40%}
.ft-art{width:97%;aspect-ratio:1;background-image:var(--atlas);background-size:400% 400%;mix-blend-mode:screen;mask-image:radial-gradient(ellipse,#000 52%,transparent 73%);-webkit-mask-image:radial-gradient(ellipse,#000 52%,transparent 73%)}
.ft-front b{position:absolute;top:5%;left:9%;font:600 clamp(25px,5vh,49px)/1 Georgia;color:#f1cd85;text-shadow:0 2px 6px #000}.ft-front b:last-child{inset:auto 9% 5% auto;transform:rotate(180deg)}
.ft-joker{background:var(--joker) center/100% 100% no-repeat}
.ft-cover{width:clamp(122px,min(35vw,26vh),228px);aspect-ratio:720/1116;position:relative;margin:12px auto 28px}
.ft-cover>div{position:absolute;inset:0;transform-origin:center 115%;transform:rotate(calc(var(--n,0)*9deg));animation:ft-fan 1s both}
.ft-cover>div:last-child{filter:drop-shadow(0 0 20px #e7ad6144)}
@keyframes ft-fan{from{transform:rotate(0) translateY(15px);opacity:0}}
.ft-rule{font-size:13px;color:#decebf;word-break:keep-all}.ft-rule strong{color:#edc17b;font:600 14px Georgia;letter-spacing:.15em;margin-right:6px}
.ft-grid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:clamp(5px,1vw,13px);width:min(100%,130vh);margin:auto}
.ft-grid .ft-slot{position:relative;width:100%;aspect-ratio:720/1116;border-radius:7%;transition:translate .22s;opacity:1}
.ft-slot:hover:enabled{translate:0 -8px}.ft-slot.used{visibility:hidden}
.ft-veil{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;flex-direction:column;gap:8px;background:#130c11bf;backdrop-filter:blur(5px);border-radius:12px;perspective:1200px;z-index:3}
.ft-hero{height:82%;aspect-ratio:720/1116;position:relative;perspective:1100px}
 .ft-flip{position:absolute;inset:0}
.ft-flip.turned .ft-front{box-shadow:0 0 32px #e1aa5455,0 8px 22px #000}
.ft-flip.closing{animation:ft-close .32s ease-in forwards}
.ft-flip.opening{animation:ft-open .42s ease-out both}
@keyframes ft-close{from{transform:none}to{transform:rotateY(89.9deg) translateY(-4px)}}
@keyframes ft-open{from{transform:rotateY(-89.9deg) translateY(-4px)}to{transform:none}}
.ft-veil strong{font-size:14px;color:#f5d496}
.ft-hands{position:absolute;inset:0;pointer-events:none;overflow:hidden}
.ft-hands i{position:absolute;top:50%;left:-3%;width:51%;aspect-ratio:2;background:var(--hand) center/contain no-repeat;animation:ft-hand 1.75s both;filter:drop-shadow(0 10px 12px #0009)}
.ft-hands i+i{left:auto;right:-3%;scale:-1 1;animation-delay:.08s}
@keyframes ft-hand{0%,100%{transform:translate(-105%,-50%)}18%,48%,76%{transform:translate(0,-50%) rotate(6deg)}34%,62%{transform:translate(-17%,-45%) rotate(-8deg)}}
.ft-list{display:grid;gap:9px;width:min(100%,580px);text-align:left}
.ft-list>div,.ft-list>button{display:grid;grid-template-columns:1fr auto;gap:4px 12px;align-items:center;text-align:left;border:1px solid #99764c88;border-radius:9px;padding:13px 16px;background:#100c12a8;font-size:14px;overflow-wrap:anywhere}
.ft-list b{grid-column:1/-1;color:#ebc784}.ft-list small{color:#d6b987}
.ft-help{width:min(92vw,400px);padding:24px}.ft-help::backdrop{background:#000a}.ft-help h2{color:#f4d397}.ft-help p{color:#eedec6}
.ft-select{width:100%;padding:9px;color:#fce7bf;background:#192938;border:1px solid #a88d62;border-radius:8px}
@media(max-width:610px){.ft-grid{grid-template-columns:repeat(5,minmax(0,1fr));width:min(100%,49vh)}.ft-panel header{font-size:11px}.ft-panel p,.ft-rule{font-size:12px}.ft-panel .ft-btn{font-size:13px;padding:11px 14px}.ft-panel main{padding:8px 0}.ft-order span{font-size:11px;padding:3px 5px}.ft-panel footer{margin-top:4px}.ft-panel header button{width:32px;height:32px}.ft-panel h1{margin:3px 0}.ft-slot .ft-back{box-shadow:inset 0 0 0 2px #100e13,0 3px 7px #0008}}
@media(max-height:520px){.ft-panel{padding:11px}.ft-panel p{margin:3px auto 6px}.ft-grid{width:min(100%,46vh)}.ft-panel footer{min-height:38px}.ft-panel h1{font-size:19px}.ft-hero{height:78%}}
@media(min-width:611px) and (max-height:520px){.ft-grid{width:min(100%,101vh)}}
@media(prefers-reduced-motion:reduce){.ft-scene *{transition:none!important;animation:none!important}.ft-hands{display:none}}

.ft-scene{--joker:url(${u.joker});--atlas:url(${u.atlas});--hand:url(${u.hand});}
.ft-panel main{margin:0;width:100%;max-width:none}.ft-panel .ft-grid{min-height:180px}.ft-panel .ft-slot{display:block}.ft-panel .ft-slot:disabled{opacity:1}.ft-panel .ft-front,.ft-panel .ft-back{display:grid}.ft-panel .ft-hero{max-width:70%}.ft-panel .ft-order{max-height:90px;overflow:auto}



.ft-panel .ft-swap-target{cursor:pointer;transition:border-color .2s,background .2s,box-shadow .2s;touch-action:manipulation}
.ft-panel .ft-swap-target.chosen{border:2px solid #f5d189;background:#7a442333;box-shadow:0 0 18px #cf935337,inset 0 0 0 1px #e7ad6b44}
.ft-panel .ft-swap-target.chosen b{color:#ffe3a5}
.ft-panel .ft-btn:disabled{opacity:.4;cursor:not-allowed;filter:grayscale(.55)}
.ft-panel footer{flex-wrap:wrap}

:host{display:block;position:fixed;inset:0;z-index:1000;pointer-events:auto}.ft-scene{font:15px/1.5 system-ui,sans-serif}.ft-panel{box-sizing:border-box}.ft-panel .ft-art{display:block;width:97%;aspect-ratio:1;background-image:var(--atlas);background-size:400% 400%;background-repeat:no-repeat}.ft-panel .ft-joker{background-image:var(--joker);background-size:100% 100%;background-position:center;background-repeat:no-repeat}.ft-panel .ft-hands i{display:block;background-image:var(--hand);background-size:contain;background-repeat:no-repeat}.ft-panel .ft-back,.ft-panel .ft-front{display:grid;position:absolute;inset:0}.ft-panel button{box-sizing:border-box} .ft-panel .ft-slot:disabled{opacity:1}.ft-slot.used{visibility:hidden}.ft-panel .ft-hero{min-height:100px}`

export const astralCss = (u: MiniUrls): string => `:host{position:fixed;inset:0;z-index:1100;display:block;color:#ffefd0;background:#050b1a;font:15px/1.5 system-ui,sans-serif;--gold:#f3cd89;--edge:#d5aa615e;--art:url(${u.art});--back:url(${u.back});--atlas:url(${u.atlas})}
*{box-sizing:border-box}
section{position:absolute;inset:0;overflow:auto;text-align:center;background:radial-gradient(ellipse at 50% 38%,#18365899,#040b19ee 78%),var(--art) center/cover;isolation:isolate}
section.tarot{background:radial-gradient(ellipse at 50% 45%,#432574cc,#0b081bee 76%),var(--art) center/cover}
section:before{content:'';position:fixed;inset:0;background-image:radial-gradient(#ffe5ae 1px,transparent 1.5px),radial-gradient(#fff8 1px,transparent 1.4px);background-size:113px 101px,163px 179px;background-position:45px 61px,7px 13px;pointer-events:none;opacity:.4;animation:twinkle 3s alternate infinite;z-index:-1}
@keyframes twinkle{to{opacity:.12}}
article{width:min(100%,920px);min-height:100%;margin:auto;padding:14px clamp(12px,3vw,34px) 24px;display:flex;flex-direction:column;justify-content:center;gap:12px}
header,nav,footer{display:flex;justify-content:center;align-items:center;gap:10px;flex-wrap:wrap}
header{justify-content:space-between;border-bottom:1px solid var(--edge);padding-bottom:10px;color:var(--gold);letter-spacing:.12em;font:14px Batang,serif}
button{font:inherit;cursor:pointer;color:inherit;border:0;background:none;touch-action:manipulation}
button:disabled{cursor:default}
button:focus-visible{outline:2px solid #fff7c1;outline-offset:4px}
header button{border:1px solid var(--edge);border-radius:50%;width:35px;height:35px;font-size:22px}
h1,h2,p{margin:0;word-break:keep-all;overflow-wrap:anywhere}
h1{font:700 clamp(22px,4vw,35px)/1.4 Batang,serif;text-shadow:0 2px 15px #000}
h2{font:700 25px Batang,serif;color:var(--gold)}
p,small{font-size:13px;color:#d9d3c8}
nav{gap:6px}nav span{border:1px solid #d6b97845;padding:5px 11px;border-radius:30px;background:#0509129c;font-size:13px;overflow-wrap:anywhere}nav .active{color:#241807;background:linear-gradient(115deg,#cc9650,#ffeab4,#d4a663);font-weight:bold}
main{display:grid;place-items:center;position:relative;min-width:0}
.orbit{width:min(93%,58vh,550px);aspect-ratio:1;position:relative;margin:10px auto;filter:drop-shadow(0 15px 24px #000a)}
canvas{width:100%;height:100%;display:block;border-radius:50%}
.pin{position:absolute;top:-2%;left:45.5%;width:9%;height:13%;clip-path:polygon(50% 0,100% 22%,50% 100%,0 22%);background:linear-gradient(90deg,#8b5019,#fff3ba 46%,#b4722d 51%,#f1c780)}
.pin:after{content:'';position:absolute;inset:12% 27% 44%;background:radial-gradient(at 34% 20%,white,#fa7355 17%,#930d26 59%,#400718);transform:rotate(45deg);border:1px solid #ffe1a3}
.deck{width:100%;display:flex;justify-content:center;align-items:center;flex-wrap:wrap;gap:clamp(7px,1.7vw,20px);padding:36px 0;perspective:1000px;min-height:clamp(260px,45vh,460px)}
.back,.front{aspect-ratio:736/1050;border-radius:6%;box-shadow:0 14px 20px #040014aa,0 0 0 1px #ccaa68;position:relative;display:block}
.back{background:#120e22 var(--back) center/100% 100%;padding:0}
.deck .back{width:min(var(--size),24vh,174px);transition:translate .25s,box-shadow .25s;transform:rotate(var(--angle))}
.deck button:hover:enabled,.deck button:focus-visible{translate:0 -16px;box-shadow:0 0 25px #f5d38988,0 0 0 2px #f8dfa4}
.deck button:hover:enabled:after{content:'✦';position:absolute;bottom:100%;left:40%;color:#ffe9ad;font-size:22px}
.focus{position:absolute;inset:0;display:grid;place-items:center;background:#080617a8;backdrop-filter:blur(6px);perspective:1100px;border-radius:24px}
.focus>div{width:min(58vw,30vh,258px);aspect-ratio:736/1050;position:relative}
.focus .back,.front{width:100%;height:100%}
.front{background:radial-gradient(ellipse,#362248,#100b21 70%);border:2px solid #e6c179;box-shadow:inset 0 0 0 5px #170c24,inset 0 0 0 6px #af8a53,0 0 44px #d5a6ff55;display:flex;flex-direction:column;justify-content:space-evenly;align-items:center;padding:8%;color:#ffda93}
.front i{width:87%;aspect-ratio:1;background-image:var(--atlas);background-size:400% 400%;mix-blend-mode:screen;mask-image:radial-gradient(#000 52%,transparent 73%)}
.front b{font:700 clamp(15px,2.7vh,24px) Batang,serif;overflow-wrap:anywhere}.front em{font:16px Georgia;letter-spacing:.24em}
.primary{border:1px solid #ffe6ac;background:linear-gradient(#ffeab4,#d3a354);box-shadow:inset 0 0 0 3px #96652744,0 6px 23px #0007;border-radius:9px;color:#251630;padding:13px 34px;font-weight:750;min-width:172px}
.primary:hover:enabled{filter:brightness(1.1)}.primary:disabled{opacity:.65}
.result{padding:11px 15px;background:#070a19b8;border:1px solid var(--edge);border-radius:12px;max-width:590px;width:100%;margin:auto;overflow-wrap:anywhere}
.result b{font-size:19px;color:var(--gold)}
.summary{display:grid;gap:10px;width:min(100%,540px);text-align:left;margin:14px auto}
.summary .result{display:grid;grid-template-columns:1fr 2fr;align-items:center;gap:5px 12px}.summary p{grid-column:2}
@media(max-width:540px){article{gap:10px;padding-top:10px}header{font-size:12px}nav span{font-size:12px;padding:4px 8px}.deck .back{width:min(var(--small),20vh,145px)}.deck{gap:10px;padding:20px 0}.orbit{width:min(96%,54vh)}.focus>div{width:min(52vw,27vh)}}
@media(max-height:510px){.orbit{width:min(85%,65vh)}.deck .back{width:min(var(--size),28vh)}.focus>div{width:35vh}.deck{min-height:55vh}}
@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
`
