// What a new page can start from. Pure data: fields for the page, and rows for lists.
import { newId } from './pages.js';

const STATUS = (options) => ({ id: newId(), name: 'Status', type: 'select', options });
const col = (name, type, options) => ({ id: newId(), name, type, ...(options && { options }) });

/** make() => {fields, rows?: [{title, cells}]}. bg marks templates written in Bulgarian. */
export const TEMPLATES = [
  { id: 'blank', name: 'Blank', icon: 'page', make: () => ({ fields: {} }) },
  { id: 'table', name: 'Table', icon: 'table', make: () => ({ fields: { kind: 'list', view: 'table', columns: [col('Date', 'date'), STATUS(['To Do', 'Doing', 'Done']), col('Note', 'text')] } }) },
  { id: 'board', name: 'Board', icon: 'board', make: () => ({ fields: { kind: 'list', view: 'board', columns: [STATUS(['To Do', 'Doing', 'Done']), col('Date', 'date')] } }) },
  { id: 'lecture', name: 'Lecture Notes', icon: 'lecture', make: (day) => ({ fields: { title: `Lecture, ${day}`, tags: ['study'], body: '**Subject:** \n\n## Main Ideas\n\n- \n\n## Definitions And Formulas\n\n| Term | Meaning |\n| --- | --- |\n|  |  |\n\n## Questions\n\n- [ ] \n\n## Summary In My Words' } }) },
  { id: 'week', name: 'Weekly Plan', icon: 'week', make: (day) => ({ fields: { title: `Week of ${day}`, body: `## This Week\n\n- [ ] \n\n${['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Weekend'].map((d) => `## ${d}\n\n- [ ] `).join('\n\n')}\n\n## What Went Well` } }) },
  { id: 'film', name: 'Film Shot List', icon: 'film', make: () => { const c = { scene: col('Scene', 'number'), size: col('Shot', 'select', ['Wide', 'Medium', 'Close-up', 'Detail']), place: col('Place', 'text'), sound: col('Sound', 'text'), done: col('Shot Done', 'check') }; return { fields: { title: 'Shot List', kind: 'list', view: 'table', columns: Object.values(c) }, rows: [{ title: 'Opening shot', cells: { [c.scene.id]: 1, [c.size.id]: 'Wide' } }] }; } },
];
