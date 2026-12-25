import {downloadJson} from '../export.js';
const icons={label:'▤',card:'▤',circle:'○',rectangle:'▭',arrow:'➜',line:'╱',polygon:'△',number_line:'↔'};
export function alternativeCards(items,h){
  return h('div','pt-compare',...items.map(o=>h('div',`pt-compare-item pt-tone-${o.tone}`,h('span','pt-compare-icon',icons[o.shape]),h('span',null,o.label))));
}
export function reportCard(report,t,h,button){
  const details={demonstrated:t.strength,partial:t.supported,needs_practice:t.needs,insufficient:t.insufficient};
  const focus=report.concepts.find(c=>c.id===report.suggestedNext.conceptId);
  const nextText=report.suggestedNext.kind==='practice_concept'?t.morePractice:t.tryExample;
  return h('section','pt-report',h('div','pt-report-top',h('div','pt-report-icon','✦'),h('div',null,h('h3',null,t.report),h('p',null,t.reportNote))),
    h('div','pt-report-counts',h('span',null,h('strong',null,String(report.activitiesCompleted.length)),t.activities),h('span',null,h('strong',null,String(report.hintsUsed)),t.hints)),
    h('ul','pt-concepts',...report.concepts.map(c=>h('li',`pt-concept pt-status-${c.status}`,h('div',null,h('strong',null,c.name),h('span','pt-status-label',t.status[c.status])),h('p',null,details[c.status]),c.improvedWithSupport?h('p','pt-improved',t.improved):null))),
    h('div','pt-next',h('strong',null,t.next),h('p',null,`${nextText}${focus?` · ${focus.name}`:''}`)),
    button(t.download,()=>downloadJson(report,'page-to-lesson-learning-report.json'),'pp-secondary'));
}
