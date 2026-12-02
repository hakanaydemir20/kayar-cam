import fs from 'fs';
import { newProject, simulateText } from '../../src/project.js';
import { makePart } from '../../src/part/part.js';
import { StockSim } from '../../src/sim/stockSim.js';
import { partRange } from '../../src/sim/inspect.js';
import { joinChannelTexts } from '../../src/ui/gcodeEditor.js';
const d='../örnek cam dosyaları/', rd=f=>fs.readFileSync(d+f,'latin1');
const [f1,f2,bar,L,cw]=process.argv.slice(2);
const P=newProject(makePart({name:'x',profile:[{z:0,r:0},{z:0,r:bar/2},{z:+L,r:bar/2},{z:+L,r:0}],features:[],source:'gcode'}));P.ops=[];P.stock.barDia=+bar;
P.tools=P.tools.filter(t=>t.num!==1).concat([{id:'c1',num:1,offset:1,name:'C/OFF',type:'cutoff',unit:'gang',width:+cw,noseR:0.1,channel:1,yPos:0,xPos:0}]);
const sim=simulateText(P,joinChannelTexts(rd(f1),rd(f2)));
const ss=new StockSim(P,sim); let last=null;
for(const m of ss.moves){ ss.seek(m.t1+1e-9); const rg=partRange(ss.stock,bar/2); const len=rg?+(rg.end-rg.front).toFixed(2):null; if(len!==last){console.log('$'+m.path,'L'+(m.line+1),m.kind,m.state?.tool?.num,m.state?.tool?.type,'sep',ss.state.separated,ss.state.attached,'len',len, sim.paths[m.path-1].lines?.[m.line]?.src?.trim()); last=len;} }
for (const g of [undefined,{dz:0.02,nth:720}]) { const t=performance.now(); const s=new StockSim(P,sim,g?{grid:g}:{}).runAll(); const rg=partRange(s.stock,bar/2); console.log('grid',JSON.stringify(g),'len',(rg.end-rg.front).toFixed(3),'ms',Math.round(performance.now()-t)); }
