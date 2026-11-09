import type {KanbanBoardSummary,KanbanBoardSettingsCatalog} from '@nestos/kanban/contracts';
import type {KanbanPresentation} from './ports';
import {escapeHTML,escapeAttr} from './html';
import {panelHeader} from './panel-header';
import {button} from './view';
export function boardSettingsForm(ui:KanbanPresentation,board:KanbanBoardSummary,catalog:KanbanBoardSettingsCatalog):string{
    return `${panelHeader(ui,ui.text('settingsTitle'))}<form data-form="board-settings">${boardSettingsFields(board,catalog)}<div class="kanban__actions"><button>${escapeHTML(ui.text('save'))}</button>${button(ui,'close-panel','close')}</div></form>`;
}
export function boardSettingsFields(board:KanbanBoardSummary,catalog:KanbanBoardSettingsCatalog):string {
    const fields=catalog.fields.map(field=>{
        const value=board.settings?.[field.name]??'';
        return `<label>${escapeHTML(field.label)}<select name="setting-${escapeAttr(field.name)}">${field.choices.map(choice=>
            `<option value="${escapeAttr(choice.value)}" ${choice.value===value?'selected':''} ${choice.disabled&&choice.value!==value?'disabled':''}>${escapeHTML(choice.label)}</option>`).join('')}</select>${field.description?`<small>${escapeHTML(field.description)}</small>`:''}</label>`;
    }).join('');
    return `${catalog.description?`<p>${escapeHTML(catalog.description)}</p>`:''}${fields}`;
}
