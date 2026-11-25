import type {KanbanManualChild} from '@nestos/kanban/contracts';

export function extractManualChecklist(text:string):KanbanManualChild[] {
    return text.split(/\r?\n/).flatMap(line=>{
        const match=/^\s*\d+[.)、]\s*\*\*(.+?)\*\*\s*[:：]\s*(\S.*)$/.exec(line);
        return match?[{title:match[1].trim(),acceptance:match[2].trim()}]:[];
    });
}

export function manualChecklistText(list:KanbanManualChild[]):string {
    return list.map(item=>item.title+'｜'+item.acceptance).join('\n');
}

export function parseManualChecklist(raw:string):KanbanManualChild[] {
    const lines=raw.split(/\r?\n/).filter(line=>line.trim()),seen=new Set<string>();
    if(lines.length>100)throw Object.assign(Error('Checklist limit'),{code:'MANUAL_CHECKLIST_INVALID'});
    return lines.map(line=>{
        const delimiter=line.indexOf('｜'),title=line.slice(0,delimiter).trim(),acceptance=line.slice(delimiter+1).trim();
        if(delimiter<1||!title||!acceptance||title.length>8000||acceptance.length>8000)
            throw Object.assign(Error('Checklist line'),{code:'MANUAL_CHECKLIST_INVALID'});
        const key=title.normalize('NFKC').toLowerCase();
        if(seen.has(key))throw Object.assign(Error('Duplicate title'),{code:'MANUAL_CHECKLIST_DUPLICATE'});
        seen.add(key);
        return {title,acceptance};
    });
}
