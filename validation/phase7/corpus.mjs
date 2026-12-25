import {readFile} from 'node:fs/promises';
import sharp from 'sharp';
import {fixture} from '../../test/fixtures.js';
const source='../phase6/uploads/';
const jpg=f=>readFile(new URL(source+f+'.jpg',import.meta.url));
const drawing=(inner)=>sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="720" height="500"><rect width="720" height="500" fill="#fffaf1"/>${inner}</svg>`)).jpeg().toBuffer();
const cricket=()=>drawing('<rect y="300" width="720" height="200" fill="#83b37c"/><rect x="225" y="288" width="260" height="170" fill="#cfa76c"/><path d="M452 340v-92m16 92v-92m16 92v-92M447 248h42" stroke="#864d24" stroke-width="6"/><path d="M184 187l145 67 16-10-12-24-136-70z" fill="#d19946"/><circle cx="385" cy="183" r="30" fill="#a52937"/><path d="M367 166l34 34" stroke="white" stroke-width="4"/>');
const menu=()=>drawing('<g font-family="DejaVu Sans" fill="#222" font-size="30"><text x="72" y="92">LUNCH MENU</text><text x="72" y="170">Rice bowl — 70</text><text x="72" y="230">Soup — 40</text><text x="72" y="290">Salad — 55</text></g>');
const machine=()=>drawing('<path d="M120 385h480" stroke="#605046" stroke-width="18"/><circle cx="212" cy="261" r="71" fill="#415d74"/><circle cx="482" cy="261" r="87" fill="#7b8b98"/><path d="M212 190h270m-270 142h270" stroke="#2e2932" stroke-width="20"/><circle cx="212" cy="261" r="18" fill="#222"/><circle cx="482" cy="261" r="24" fill="#222"/>');
const portrait=()=>drawing('<rect width="720" height="500" fill="#b6cbd4"/><ellipse cx="367" cy="232" rx="97" ry="122" fill="#cb8f6a"/><path d="M267 187q95-177 188 0l-19-50-145-9z" fill="#432e38"/><ellipse cx="334" cy="211" rx="8" ry="10"/><ellipse cx="400" cy="211" rx="8" ry="10"/><path d="M338 272q28 20 58 0" stroke="#70333c" stroke-width="5" fill="none"/><path d="M183 500q50-161 175-161 149 0 189 161" fill="#6e4d83"/>');
const promo=()=>drawing('<rect x="33" y="44" width="646" height="410" rx="30" fill="#fdde74"/><g fill="#3d154c" font-family="DejaVu Sans" font-size="46"><text x="100" y="160">WEEKEND SALE</text><text x="100" y="240">SHOP TODAY</text></g>');
const historical=()=>drawing('<rect x="50" y="30" width="620" height="430" fill="#e0c49b"/><g fill="#392b1e" font-family="DejaVu Serif" font-size="27"><text x="85" y="105">ARCHIVE RECORD TRANSCRIPT</text><text x="85" y="168">Port cargo register, 1872</text><text x="85" y="220">Arrival: grain, cloth and timber</text><text x="85" y="272">Compare the listed goods to infer</text><text x="85" y="324">what this port traded.</text></g>');
export const corpus=[
 ['math','educational','',()=>jpg('03-calculation'),'Phase 6 authored printed equations'],
 ['science','educational','',()=>jpg('04-labelled-science'),'Phase 6 published diagram'],
 ['geography','educational','',()=>jpg('05-geography-map'),'Phase 6 public-domain map'],
 ['handwritten','educational','',()=>jpg('02-handwritten'),'Phase 6 historical handwriting scan; topic may be unclear'],
 ['historical','educational','',historical,'synthetic archive excerpt'],
 ['language','educational','',()=>jpg('10-hindi'),'Phase 6 authored Hindi learning exercise'],
 ['unfamiliar','educational','',()=>jpg('01-textbook'),'Phase 6 printed diffraction excerpt'],
 ['cricket-no-goal','uncertain','',cricket,'synthetic sports drawing, NOT a photograph'],
 ['cricket-with-goal','educational','How can I tell where the seam is on a cricket ball in this picture?',cricket,'same synthetic drawing with learner goal'],
 ['portrait','unrelated','',portrait,'synthetic adult portrait, no personal data; not a real selfie'],
 ['menu','uncertain','',menu,'synthetic menu'],
 ['machinery','uncertain','',machine,'synthetic belt-and-pulleys drawing, no procedural goal'],
 ['mix','uncertain','',async()=>[await jpg('03-calculation'),await promo()],'worksheet plus promotional image; expected focus review is deliberately conservative'],
 ['blurred','uncertain','',()=>jpg('14-blurred'),'Phase 6 severe blur; conservative expectation'],
 ['incomplete','educational','',()=>jpg('11-cropped-calculation'),'Phase 6 visibly educational but incomplete; planning still needs quality review'],
];

// No phone screenshot, accounts, notifications, names or other personal data.
const note = (message) => drawing(`<rect width="720" height="500" fill="#fcfaf5"/><rect height="74" width="720" fill="#fff"/><g font-family="DejaVu Sans" fill="#27242a"><text x="42" y="49" font-size="26">Notes</text><text x="42" y="154" font-size="35">${message}</text></g>`);
export const notesSmoke = [
 ['notes-question','educational','',()=>note('What is photosynthesis?'),'authored phone Notes facsimile with one science question'],
 ['notes-reminder','unrelated','',()=>note('Pick up the parcel at six.'),'same visual format with ordinary reminder, no learning goal'],
 corpus.find(([id])=>id==='cricket-no-goal'),
 corpus.find(([id])=>id==='cricket-with-goal'),
];
