import fs from 'fs';
import { newProject, simulateText } from '../../src/project.js';
import { makePart } from '../../src/part/part.js';
import { joinChannelTexts } from '../../src/ui/gcodeEditor.js';
const d='../örnek cam dosyaları/', k=process.argv[2], f1=process.argv[3], f2=process.argv[4];
const rd=f=>fs.readFileSync(d+f,'latin1');
const P=newProject(makePart({name:'x',profile:[{z:0,r:0},{z:0,r:5.5},{z:30,r:5.5},{z:30,r:0}],features:[],source:'gcode'}));P.ops=[];P.stock.barDia=11;
const sim=simulateText(P,joinChannelTexts(rd(f1),rd(f2)));
const lines=sim.paths[0].lines;
for(const m of sim.paths[0].moves){ if(m.line>=50&&m.line<=72) console.log(m.line+1, m.kind, m.event||'', m.state?.tool?.num, m.state?.tool?.type, m.state?.tool?.unit, m.state?.tool?.dia, JSON.stringify(m.to), m.state?.main?.dir, lines?.[m.line]?.src?.trim()); }
console.log(sim.errors.slice(0,8));
