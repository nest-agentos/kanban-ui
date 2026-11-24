import type {KanbanBoardSummary,KanbanBoardSettingsCatalog,KanbanCommand} from '@nestos/kanban/contracts';
import {kanbanExecutionLimits} from '@nestos/kanban/contracts';
import type {KanbanPresentation} from './ports';
import {escapeHTML,escapeAttr} from './html';
import {panelHeader} from './panel-header';
import {button} from './view';
export function boardSettingsForm(ui:KanbanPresentation,board:KanbanBoardSummary,catalog:KanbanBoardSettingsCatalog):string{
    return `${panelHeader(ui,ui.text('settingsTitle'))}<form data-form="board-settings">${boardSettingsFields(board,catalog,ui.text)}<div class="kanban__actions"><button>${escapeHTML(ui.text('save'))}</button>${button(ui,'close-panel','close')}</div></form>`;
}
export function boardSettingsFields(board:KanbanBoardSummary,catalog:KanbanBoardSettingsCatalog,text?:KanbanPresentation['text']):string {
    const fields=catalog.fields.map(field=>{
        const value=board.settings?.[field.name]??'';
        return `<label>${escapeHTML(field.label)}<select name="setting-${escapeAttr(field.name)}">${field.choices.map(choice=>
            `<option value="${escapeAttr(choice.value)}" ${choice.value===value?'selected':''} ${choice.disabled&&choice.value!==value?'disabled':''}>${escapeHTML(choice.label)}</option>`).join('')}</select>${field.description?`<small>${escapeHTML(field.description)}</small>`:''}</label>`;
    }).join('');
    return `${text?executionLimits(board.policy,text):''}${catalog.description?`<p>${escapeHTML(catalog.description)}</p>`:''}${fields}`;
}

function executionLimits(policy:KanbanBoardSummary['policy'],text:KanbanPresentation['text']):string {
    const {inProgress:slots,perAssignee}=kanbanExecutionLimits(policy);
    return `<label>${escapeHTML(text('executionSlots'))}<input name="executionSlots" type="number" min="1" step="1" required value="${escapeAttr(String(slots))}"></label>
        <label>${escapeHTML(text('executionSlotsPerAssignee'))}<input name="executionSlotsPerAssignee" type="number" min="1" step="1" required value="${escapeAttr(String(perAssignee))}"></label>`;
}

export function boardSettingsCommand(data:FormData,catalog:KanbanBoardSettingsCatalog,values:Record<string,string>):Extract<KanbanCommand,{type:'configure-board-settings'}> {
    const settings={...values};
    for(const field of catalog.fields)settings[field.name]=String(data.get('setting-'+field.name)??values[field.name]??'');
    return {type:'configure-board-settings',settings,executionSlots:Number(data.get('executionSlots')),executionSlotsPerAssignee:Number(data.get('executionSlotsPerAssignee'))};
}
