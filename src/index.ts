import {bindDecisionHarnessModels,selectedDecisionHarnessModels} from './decision-harness-models';
import {endedDecisionFilter,selectDecisionStatusGroup,syncFilterSelection} from './decision-filters';
import {LOOP_BOARD_PATH, LOOP_CATALOG_PAGE_SIZE, loopCatalogView, loopRecurrenceAction, readLoopCatalog, type LoopCatalogRow} from './loop-catalog';
import {loopBoardView, loopTask, loopTaskDetail, type LoopDecision} from './loop-board';
import type {KanbanDecisionFilters,DecisionFilterState,KanbanExternalReference} from '@nestos/kanban/contracts';
import {mountDetailIdentity} from './detail-identity';
import {DecisionDeliveryEditor} from './decision-delivery-editor';
import {DecisionRecurrenceEditor,recurrenceReceipts,readDecisionRecurrence,syncDecisionRunMode} from './decision-recurrence';
import {DecisionDraftSelection} from './decision-drafts';
import {updateDecisionDurations} from './decision-duration';
import {ContextHint} from './context-hint';
import {DecisionArchiveSelection} from './decision-archive';
import {operationFeedback} from './operation-feedback';
import {boardSettingsCommand,boardSettingsForm} from './settings';
import {decisionFailure} from './decision-conversations';
import {readDecisionTablePage,decisionProjectReferences,type DecisionTableRow} from './decision-table-data';
import {DEFAULT_DECISION_SORT,decisionSort,type DecisionSort} from './decision-sort';
import {boardWorkResourcesView,boardResourceRow} from './board-work-resources';
import {commentsView} from './detail-content';
import {recoveryView,reportUsageView,reportReceiptView} from './recovery';
import {updateChildrenSection,sameGroupDetails} from './children-render';
import {itemOverviewStatus} from './item-overview';
import {entityTime} from './entity-identity';
import {decisionHarnessDraft,resourceSummary,resourceSortText,decisionResourcesForm,decisionHarnessRecoveryForm,taskHarnessRecoveryForm,selectedDecisionResources,syncDecisionResources} from './decision-resources';
import {decisionListPath,decisionResourceFilter,sameResource} from './decision-navigation';
import {taskControls,taskIndicator} from './task-state';
import {itemMetadata} from './item-summary';
import {cardTaskStatus,cardSessionView} from './card-session';
import {canRetryPlanning,observedPlanningRetry,planningRetryView,type PlanningRetry} from './planning-retry';
import {planningSessionsView} from './planning-session';
import {verificationQueue} from './deferred-verification';
import {batchVerificationView,requestVerificationWaiverReason} from './batch-verification';
import {panelHeader} from './panel-header';
import {updateTaskCountdowns} from './task-state';
import {projectKanbanTask,kanbanReference,kanbanTaskType,kanbanColumnStatus,isKanbanRecurringRunBoard,isKanbanHumanChecklistTask} from '@nestos/kanban/contracts';
import {editTaskForm} from './forms';
import {automationForm, preparationFields} from './automation';
import {KanbanSuggestions} from './suggestions';
import {showConfirmDialog,mountTitleBar as mountSharedTitleBar} from '@nestos/ui-common';
import {KanbanDrawer, drawerMarkup, preserveBoardScroll} from './drawer';
import {escapeHTML, escapeAttr} from './html';
import {childrenView,childrenProgressView,childrenApprovalsView, childType} from './children';
import {sessionLink,linkPair} from './session-links';
import {failureDetails} from './diagnostics';
import {activeDeliverySessions,itemOperationsView,scopeOperationView,operationEntries} from './operations';
import type {KanbanItemOperationRequest,KanbanItemOperations,KanbanTaskRead,KanbanTaskSnapshot} from '@nestos/kanban/contracts';
import {workResourcesView} from './work-resources';
import {finalizationStatus} from './group-finalization';
import {relatedSessionsView} from './session-view';
import {randomUUID} from './random';
import type {KanbanUIOptions} from './ports';
import {createRenderer} from './renderer';
import {ResourceCatalog} from './resource-catalog';
import type {KanbanBoardSummary, KanbanDecisionSourceSession, KanbanCommand, KanbanItem, KanbanSessionItemPage, KanbanSessionActivityQuery, KanbanPrincipal, KanbanRequest} from '@nestos/kanban/contracts';
import {actionCommand, boardInput, formCommand, value} from './commands';

export class KanbanWorkbench {
    private planningRetry?: PlanningRetry;
    private planningRetryTimer?: ReturnType<typeof setTimeout>;
    private deliveryEditor?:DecisionDeliveryEditor;
    private recurrenceEditor?:DecisionRecurrenceEditor;
    private readonly loopRecurrenceEditors=new Map<string,DecisionRecurrenceEditor>();
    private readonly decisionDraftSelection=new DecisionDraftSelection();
    private readonly hints=new ContextHint();
    private verificationBoard?: import('@nestos/kanban/contracts').KanbanBoard;
    private settingsEditor?:{boardId:string;revision:number;values:Record<string,string>;catalog:import('@nestos/kanban/contracts').KanbanBoardSettingsCatalog};
    private restartRequest?:{boardId:string;request:import('@nestos/kanban/contracts').KanbanRestartRequest};
    private board?: KanbanBoardSummary;
    private page?: KanbanSessionItemPage;
    private actor?: KanbanPrincipal;
    private automationCatalog?: import('@nestos/kanban/contracts').KanbanAutomationCatalog;
    private item?: KanbanItem;
    private eventRead?:{key:string;promise:Promise<import('@nestos/kanban/contracts').KanbanEvent[]>};
    private editing?: {itemId:string; editId:string};
    private itemArchived = false;
    private itemTaskPhase: ReturnType<typeof projectKanbanTask>['phase'] = 'waiting-start';
    private operations?: KanbanItemOperations;
    private workResourceSnapshot?:{itemId:string;rows:import('@nestos/kanban/contracts').KanbanWorkResource[]};
    private configurationReload?:{key:string;operationId:string;revision?:string};
    private recovery?:import('@nestos/kanban/contracts').KanbanTaskRecovery;
    private boardId = '';
    private decisionHarnessRecovery?:import('@nestos/kanban/contracts').KanbanRecordConversation;
    private decisionOperation?:{boardId:string;id:string;selectScope?:boolean;manualStart?:true;resources?:import('@nestos/kanban/contracts').KanbanExternalReference[];primaryResource?:import('@nestos/kanban/contracts').KanbanExternalReference;moduleIds?:string[];harnesses?:import('@nestos/kanban/contracts').KanbanStageHarnesses;harnessModels?:import('@nestos/kanban/contracts').KanbanStageHarnessModels;sourceSession?:KanbanDecisionSourceSession;recurrence?:import('@nestos/kanban/contracts').KanbanRecurrence|null};
    private worktreeView=false;
    private batchVerificationPage=false;
    private batchVerificationCursor?:string;
    private selectedVerificationBatch?:string;
    private batchVerificationSignature?:string;
    private worktreeCursor?:string;
    private includeCleanedWorktrees=false;
    private worktreePage?:import('@nestos/kanban/contracts').KanbanBoardWorkResourcePage;
    private cleanupRequests=new Map<string,string>();
    private recordKind?: 'log' | 'decision';
    private recordResource?:import('@nestos/kanban/contracts').KanbanExternalReference;
    private itemResourceCatalog?:readonly import('@nestos/kanban/contracts').KanbanRecordResource[];
    private readonly resources:ResourceCatalog;
    private readonly presentation:import('./ports').KanbanPresentation;
    private get resourceCatalog(){return this.resources.resources;}
    private get resourceCatalogError(){return this.resources.error;}
    private recordId = '';
    private recurrenceHistoryKey='';
    private recurrenceHistoryCursor?:string;
    private recurrenceHistoryPrevious:Array<string|undefined>=[];
    private recurrenceHistoryNext?:string;
    private loopCatalog = false;
    private loopCatalogTab = false;
    private loopCatalogOffset = 0;
    private loopFilters:KanbanDecisionFilters={includeArchived:true};
    private loopCatalogRows: LoopCatalogRow[] = [];
    private loopCatalogBoards: KanbanBoardSummary[] = [];
    private loopCreationBoard?: string;
    private loopSource?: KanbanDecisionSourceSession;
    private loopId = '';
    private loopDraft = false;
    private loopDecision?: LoopDecision;
    private loopRuns: import('@nestos/kanban/contracts').KanbanRecordExecution[] = [];
    private loopDecisionTab = false;
    private loopCursor?: string;
    private loopNext?: string;
    private loopPrevious: Array<string | undefined> = [];
    private recordDetailKind?:'log'|'decision';
    private recordRevision?:number;
    private childPageCursor?:string;
    private childPageItemId?:string;
    private childrenTotal=0;
    private attentionRevision?:number;
    private conversationSnapshot?:{boardId:string;signature:string};
    private recordPage?: import('@nestos/kanban/contracts').KanbanRecordPage;
    private recordCursor?: string;
    private decisionFilters:KanbanDecisionFilters={};
    private decisionSelectionScope='';
    private readonly decisionSelection=new DecisionArchiveSelection();
    private decisionBadge?:{scope:string;count:number;revision?:number};
    private decisionSort:DecisionSort=DEFAULT_DECISION_SORT;
    private endedDecisionSort?:DecisionSort;
    private get recordDecisionSort():DecisionSort {
        return endedDecisionFilter(this.decisionFilters.states)?this.endedDecisionSort??DEFAULT_DECISION_SORT:this.decisionSort;
    }
    private suggestions!: KanbanSuggestions;
    private drawer!: KanbanDrawer;
    private itemId = '';
    private query: KanbanSessionActivityQuery = {view:'all',excludeArchived:true,groupBy:'management',limit:50};
    private activityTimer?: ReturnType<typeof setInterval>;
    private generation = 0;
    private eventGeneration = 0;
    private abort = new AbortController();
    private busy = false;
    private background?: Promise<void>;
    private operationStage = 'ui.operation';
    private dirty = false;
    private visible = true;
    private invalid = false;
    private unavailable = false;
    private pending?: {boardId: string; fingerprint: string; request: KanbanRequest};
    private readonly ui;
    private releaseNavigation?: () => void;
    private readonly windowMounts = new Map<HTMLElement, () => void>();
    constructor(private readonly options: KanbanUIOptions, private readonly container?: HTMLElement) {
        this.resources=new ResourceCatalog(()=>options.service?.recordResources?.()??Promise.resolve([]),options.presentation);
        this.presentation=this.resources.presentation;
        this.ui=createRenderer({...this.presentation,settingsAvailable:!!options.openSettings||!!options.service});
    }
    async start(): Promise<void> {
        const {sidebar, editor} = this.options, signal = this.abort.signal;
        sidebar?.classList.add('kanban__sidebar'); editor.classList.add('kanban');
        editor.innerHTML = `<p data-status role="status"></p><p data-error role="alert"></p><div data-retry hidden>${this.ui.button('refresh', 'retry')}</div><div data-content class="kanban__content"></div>${drawerMarkup(this.presentation)}`;
        this.drawer = new KanbanDrawer(editor, sidebar,this.presentation);
        signal.addEventListener('abort',()=>this.hints.close(),{once:true});
        editor.addEventListener('keydown',event=>{const target=(event.target as HTMLElement).closest<HTMLElement>('[data-context-help]');if(target&&target.tagName!=='BUTTON'&&['Enter',' '].includes(event.key)){event.preventDefault();this.hints.show(target,target.dataset.contextHelp!);}},{signal});
        this.suggestions = new KanbanSuggestions(editor, this.options.service, () => this.boardId, this.presentation);
        document.addEventListener('pointerdown', event => {
            for (const menu of editor.querySelectorAll<HTMLDetailsElement>('[data-popover][open]')) if (!menu.contains(event.target as Node)) menu.open = false;
        }, {signal});
        editor.addEventListener('toggle', event => {
            const opened = event.target;
            if(opened instanceof HTMLDetailsElement&&opened.open&&opened.hasAttribute('data-decision-sessions')){void this.loadDecisionSessions();return;}
            if(opened instanceof HTMLDetailsElement&&opened.open&&opened.hasAttribute('data-item-comments')){if(this.item)this.loadComments(this.generation,this.item);return;}
            if (opened instanceof HTMLDetailsElement && opened.open && opened.hasAttribute('data-item-history')) {if(this.item)this.loadItemHistory(this.generation,this.item); return;}
            if (opened instanceof HTMLDetailsElement && opened.open && opened.hasAttribute('data-item-fixes')) {if(this.item)this.loadTaskFixes(this.generation,this.item);return;}
            if (opened instanceof HTMLDetailsElement && opened.open && opened.hasAttribute('data-task-definition')) {this.drawer.renderVisibleMarkdown();return;}
            if (opened instanceof HTMLDetailsElement && opened.open && opened.hasAttribute('data-related-sessions')) {void this.loadRelatedSessions(); return;}
            if (opened instanceof HTMLDetailsElement && opened.open && opened.hasAttribute('data-work-resources')) {void this.loadWorkResources(); return;}
            if (!(opened instanceof HTMLDetailsElement) || !opened.hasAttribute('data-popover')) return;
            if(!opened.open){if(opened.matches('.kanban__filter-checklist')&&this.invalid)this.refreshInBackground();return;}
            for (const menu of editor.querySelectorAll<HTMLDetailsElement>('[data-popover][open]')) if (menu !== opened) menu.open = false;
        }, {capture: true, signal});
        editor.addEventListener('change',event=>{
            const archiveTarget=event.target;
            if(archiveTarget instanceof HTMLSelectElement&&archiveTarget.hasAttribute('data-verification-timeout')){
                const timeoutSeconds=Number(archiveTarget.value);
                const enabled=archiveTarget.dataset.autoRepair==='true';
                if(Number.isInteger(timeoutSeconds))void this.run(async()=>{
                    this.operationStage='ui.batch-verification-timeout';
                    await this.options.service?.configureBatchVerification?.(this.boardId,randomUUID(),enabled,timeoutSeconds);
                    await this.showBatchVerification();
                });
                return;
            }
            if(archiveTarget instanceof HTMLInputElement&&archiveTarget.hasAttribute('data-waive-case')){
                const card=archiveTarget.closest<HTMLElement>('[data-verification-result]');
                const button=card?.querySelector<HTMLButtonElement>('[data-action="batch-verification-waive"]');
                const count=card?.querySelectorAll<HTMLInputElement>('input[data-waive-case]:checked').length??0;
                if(button)button.textContent=count?this.ui.label('batchVerification.waiveSelected',{count}):this.ui.label('batchVerification.waive');
                return;
            }
            if(archiveTarget instanceof HTMLInputElement&&(archiveTarget.hasAttribute('data-decision-select')||archiveTarget.hasAttribute('data-decision-draft-select')||archiveTarget.hasAttribute('data-decision-select-all'))){
                for(const record of this.recordPage?.items??[])if(archiveTarget.hasAttribute('data-decision-select-all')||record.id===archiveTarget.dataset.decisionSelect)this.decisionSelection.select(record,archiveTarget.checked);
                for(const row of (this.recordPage as import('./decision-table-data').DecisionTablePage|undefined)?.decisionRows??[])if(row.kind==='conversation'&&(archiveTarget.hasAttribute('data-decision-select-all')||row.value.id===archiveTarget.dataset.decisionDraftSelect))this.decisionDraftSelection.select(row.value,archiveTarget.checked);
                this.paintRecords();return;
            }
            if(event.target instanceof HTMLSelectElement&&event.target.hasAttribute('data-record-resource')){const value=event.target.value;void this.run(()=>this.filterDecisionResources(value));return;}
            const target=event.target;
            if(target instanceof HTMLInputElement&&target.name==='decisionRunMode'&&target.form?.dataset.form==='decision-conversation'){syncDecisionRunMode(target.form);return;}
            if(target instanceof HTMLInputElement&&['decisionResource','decisionModule'].includes(target.name)&&target.form?.dataset.form==='decision-conversation'){syncDecisionResources(target.form);return;}
            if(target instanceof HTMLSelectElement&&['decisionRunMode','cadence','trigger'].includes(target.name)&&target.form?.dataset.form==='decision-conversation'){syncDecisionRunMode(target.form);return;}if(target instanceof HTMLSelectElement&&target.name==='primaryResource'){syncDecisionResources(target.closest('form')!);return;}if(!(target instanceof HTMLSelectElement)||target.name!=='kind')return;
            const resource=target.closest('form')?.querySelector<HTMLSelectElement>('select[name="itemResource"]');
            if(resource)resource.required=resource.dataset.resourceRequired==='true'&&target.selectedOptions[0]?.dataset.executable==='true';
        },{signal});
        editor.addEventListener('keydown', event => {
            if(event.key==='Escape'&&this.hints.anchor){event.preventDefault();event.stopPropagation();this.hints.close();return;}
            const menu = editor.querySelector<HTMLDetailsElement>('[data-popover][open]');
            if (event.key === 'Escape' && menu) {event.preventDefault(); event.stopPropagation(); menu.open = false; menu.querySelector<HTMLElement>('summary')?.focus(); return;}

            this.drawer.keydown(event);
            if (event.key === 'Escape' && this.drawer.open) {event.preventDefault(); void this.run(() => this.requestClose(false));}
        }, {signal});
        for (const element of sidebar ? [sidebar, editor] : [editor]) element.addEventListener('click', event => {
            if (event instanceof MouseEvent && (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0)) return;
            if ((event.target as HTMLElement).closest('[data-action="new-loop-decision"]:not(:disabled)')) {
                if (!this.busy && !this.dirty) void this.requestLoopCreation().catch(error => {
                    this.reportRead('ui.loop.create', error);
                    this.error(errorText(error, this.ui.label, 'ui.loop.create'));
                });
                return;
            }
            const help=(event.target as HTMLElement).closest<HTMLElement>('[data-context-help]');
            if(help){if(!help.matches(':disabled'))this.hints.show(help,help.dataset.contextHelp!);return;}
            if (!(event.target as HTMLElement).closest('[data-action], [data-board], [data-item], [data-session], [data-record], [data-context]')) return;
            if((event.target as HTMLElement).closest('a[data-item],a[data-action="open-decision-task"],a[data-action="batch-verification-task"],a[data-action="batch-verification-open"]'))event.preventDefault();
            void this.run(async () => {
                await this.click(event);
                if (element === sidebar) this.options.activated?.();
            });
        }, {signal});
        sidebar?.addEventListener('submit', event => {event.preventDefault(); void this.run(() => this.submit(event));}, {signal});
        editor.addEventListener('submit', event => {event.preventDefault(); void this.run(() => this.submit(event));}, {signal});
        editor.addEventListener('change', event => {
            const target = event.target as HTMLSelectElement;
            const checklist=target.closest<HTMLElement>('.kanban__filter-checklist');
            if(checklist)syncFilterSelection(this.presentation,checklist);
            if(target.name==='view'&&target.form?.dataset.form==='filter'){
                const phase=target.form.querySelector<HTMLSelectElement>('select[name=phase]');
                if(phase)phase.value='';
                target.form.requestSubmit();
            }
            if (target.name === 'preparation' && this.board && this.automationCatalog) {
                const container = editor.querySelector('[data-preparation-options]');
                if (container) container.innerHTML = preparationFields(this.board, this.automationCatalog, target.value ? JSON.parse(target.value) : null);
            }
        }, {signal});
        editor.addEventListener('input', event => {
            const target = event.target as HTMLElement;
            if (target.closest('[data-form=reference]')) return;
            if (target.closest('form')) this.generation++;
            if (target.closest('[data-panel]')) {this.dirty = true; this.options.changed?.();}
        }, {signal});
        this.activityTimer = setInterval(() => {
            if (!this.visible || document.hidden) return;
            updateTaskCountdowns(this.options.editor, this.presentation);
            updateDecisionDurations(this.options.editor);
            if ((this.boardId&&this.options.service?.recordConversations) || this.options.service?.queryActivity && (this.board?.automation?.enabled || this.page?.items.some(item => item.execution)||this.page?.groups?.some(group=>group.items.some(item=>item.execution))
                || this.query.execution && this.query.execution !== 'all')) this.refreshInBackground(true);
        }, 15000);
        if (this.options.initialResource !== undefined) await this.openResource(this.options.initialResource);
        else await this.run(() => this.refresh());
    }
    open(target: {boardId?: string; itemId?: string; recordId?: string}): Promise<void> {
        const path = target.boardId ? `/board/${encodeURIComponent(target.boardId)}${target.recordId ? '/@record/' + encodeURIComponent(target.recordId) : target.itemId ? '/' + encodeURIComponent(target.itemId) : ''}` : '/';
        return this.openResource(path);
    }
    dispose(): Promise<void> {return this.destroy();}
    async openResource(path: string, navigation?: 'within-action'): Promise<void> {
        if (this.dirty || this.busy && navigation !== 'within-action') throw new Error(this.ui.label('unsaved'));
        this.unavailable = false;
        await this.loadResource(path);
    }
    private async loadResource(path: string): Promise<void> {
        this.closePanel();
        this.loopCatalog = path === LOOP_BOARD_PATH;
        if (this.loopCatalog) this.board = undefined;
        this.loopCatalogTab = false; this.loopCatalogOffset = 0; this.loopCreationBoard = undefined; this.loopSource = undefined;
        const parts = path.split('/'); this.boardId = decodeURIComponent(parts[2] ?? ''); this.itemId = decodeURIComponent(parts[3] ?? '');
        this.loopDraft = parts[3] === '@loop-draft';
        this.loopId = parts[3] === '@loop' || this.loopDraft ? decodeURIComponent(parts[4] ?? '') : '';
        this.loopDecision = undefined; this.loopDecisionTab = !!this.loopId;
        this.loopRuns = [];
        this.loopCursor = this.loopNext = undefined; this.loopPrevious = [];
        if (this.loopId) this.itemId = '';
        const scoped=parts[1]==='@resource';
        this.recordResource=scoped&&parts[2]&&parts[3]?{system:decodeURIComponent(parts[2]),id:decodeURIComponent(parts[3])}:parts[3]==='@decision'&&parts[4]&&parts[5]?{system:decodeURIComponent(parts[4]),id:decodeURIComponent(parts[5])}:undefined;
        this.decisionFilters={};this.endedDecisionSort=undefined;
        if(scoped){this.boardId='';this.itemId='';}
        this.worktreeView=parts[3]==='@worktrees';this.worktreeCursor=undefined;if(this.worktreeView)this.itemId='';
        this.batchVerificationPage=parts[3]==='@verification';this.batchVerificationCursor=undefined;this.batchVerificationSignature=undefined;
        this.selectedVerificationBatch=this.batchVerificationPage&&parts[4]?decodeURIComponent(parts[4]):undefined;
        if(this.batchVerificationPage)this.itemId='';
        this.recordId = parts[3] === '@record' ? decodeURIComponent(parts[4] ?? '') : '';
        if (this.recordId) this.itemId = '';
        this.recordKind = ['@log', '@decision'].includes(parts[3] ?? '') ? parts[3].slice(1) as 'log' | 'decision' : undefined;
        if (this.recordKind) this.itemId = '';
        this.recordCursor = undefined;
        this.query = {view:'all',excludeArchived:true,groupBy:'management',limit:50};
        if (this.busy) await this.refresh(true); else await this.run(() => this.refresh(true));
    }
    createLoopDecision(): Promise<void> {return this.createDecision(true);}
    createDecision(recurringOnly = false, sourceBoard?: string, source?: KanbanDecisionSourceSession): Promise<void> {return this.run(async () => {
        if (this.dirty) throw new Error(this.ui.label('unsaved'));
        const boardId = this.loopCatalog ? sourceBoard : this.boardId;
        const board = this.loopCatalog ? this.loopCatalogBoards.find(row => row.id === boardId) : this.board;
        if (!boardId || (this.loopCatalog && !board) || board?.lifecycle || !this.options.service?.startRecordConversation) {
            throw Object.assign(new Error('Decision session unavailable'), {code:'DECISION_SESSION_UNAVAILABLE'});
        }
        if (this.decisionOperation?.boardId !== boardId || JSON.stringify(this.decisionOperation.sourceSession) !== JSON.stringify(source)) this.decisionOperation = undefined;
        this.loopSource = source;
        this.loopCreationBoard = this.loopCatalog ? boardId : undefined;
        if (this.loopCatalog && (this.loopCatalogTab || this.loopCatalogOffset)) {
            this.loopCatalogTab = false; this.loopCatalogOffset = 0; this.renderLoopCatalog();
        }
        await this.chooseDecisionResources(this.loopCatalog || recurringOnly);
    });}
    createBoard(): Promise<void> {return this.run(async () => {
        if (this.dirty) throw new Error(this.ui.label('unsaved'));
        await this.showBoardForm();
    });}
    private async showBoardForm(): Promise<void> {
        this.operationStage = 'ui.principal';
        if (!this.actor && this.options.service) this.actor = await this.options.service.currentPrincipal();
        if (this.abort.signal.aborted) return;
        this.itemId = ''; this.drawer.show(this.ui.newBoardForm(), 'new-board'); this.dirty = true;
    }
    getActiveResourceId(): string {if(this.batchVerificationPage)return '/board/'+encodeURIComponent(this.boardId)+'/@verification'+(this.selectedVerificationBatch?'/'+encodeURIComponent(this.selectedVerificationBatch):'');if(this.loopCatalog)return LOOP_BOARD_PATH;if(this.loopId)return `/board/${encodeURIComponent(this.boardId)}/${this.loopDraft?'@loop-draft':'@loop'}/${encodeURIComponent(this.loopId)}`;if(this.recordResource&&(!this.boardId||this.recordKind==='decision'&&!this.recordId&&!this.itemId))return decisionListPath(this.boardId,this.recordResource);return this.boardId ? `/board/${encodeURIComponent(this.boardId)}${this.worktreeView?'/@worktrees':this.recordId ? '/@record/' + encodeURIComponent(this.recordId) : this.itemId ? '/' + encodeURIComponent(this.itemId) : this.recordKind ? '/@' + this.recordKind : ''}` : '/';}
    getViewState() {
        const title=this.batchVerificationPage?this.ui.label(this.selectedVerificationBatch?'batchVerification.report':'batchVerification.title'):this.loopCatalog?this.ui.label('loops'):this.loopDecision?.title||(this.board?.title??this.ui.label(this.recordResource?'projectDecisions':'title'))+(this.recordResource?' · '+this.recordResource.id:'');
        return {title: this.drawer?.open ? this.panel().querySelector('h3')?.textContent ?? this.board?.title : title,
            context: this.board?.title, dirty: this.dirty, busy: this.busy, unavailable: this.unavailable};
    }
    /** An authoritative host catalog can revoke a resource without discarding its draft. */
    setResourceUnavailable(): void {
        if (this.unavailable || this.abort.signal.aborted) return;
        this.unavailable = true; this.invalid = false; this.generation++;
        this.suggestions.destroy();
        const notice = document.createElement('section'); notice.setAttribute('role','status'); notice.dataset.resourceUnavailable = '';
        const message = document.createElement('p'); message.textContent = this.ui.label('resourceUnavailable');
        const back = document.createElement('button'); back.type = 'button'; back.dataset.action = 'unavailable-return'; back.textContent = this.ui.label('returnToBoards');
        notice.append(message,back); (this.drawer.open ? this.panel() : this.content()).prepend(notice);
        this.options.editor.querySelectorAll<HTMLButtonElement>('form button:not([type]),form button[type=submit],form input[type=submit]')
            .forEach(button => {button.disabled = true;});
        this.error(''); this.options.changed?.();
    }
    captureRecovery(): unknown {if (this.busy || this.dirty) throw new Error(this.ui.label('unsaved')); return null;}
    restoreRecovery(): void {}
    suspendForRecovery(): void {this.generation++; this.abort.abort(); clearTimeout(this.planningRetryTimer); this.suggestions?.destroy();if(this.activityTimer) clearInterval(this.activityTimer);}
    async destroy(): Promise<void> {
        for (const release of this.windowMounts.values()) release(); this.windowMounts.clear();
        this.suspendForRecovery(); this.releaseNavigation?.(); this.releaseNavigation = undefined; this.suggestions?.destroy(); this.drawer?.destroy(); this.options.sidebar?.replaceChildren(); this.options.editor.replaceChildren(); this.options.editor.inert = false;
        this.options.editor.classList.remove('kanban'); this.options.sidebar?.classList.remove('kanban__sidebar');
        this.container?.replaceChildren(); this.container?.classList.remove('kanban-layout');
    }
    invalidateFromEvents(): void {
        if (this.unavailable) return;
        this.invalid = true; this.eventGeneration++;this.resources.invalidate();
        this.refreshInBackground();
    }
    setVisible(visible: boolean): void {
        this.visible = visible;
        if (visible) this.renderPlanningRetry();
        else clearTimeout(this.planningRetryTimer);
        if (visible && this.invalid) this.invalidateFromEvents();
    }
    private backgroundReadError=false;
    private backgroundScheduled=false;
    private backgroundFull=false;
    private refreshInBackground(activityOnly=false):void {
        if(this.abort.signal.aborted)return;
        this.backgroundFull ||= !activityOnly;
        if(this.backgroundScheduled)return;
        this.backgroundScheduled=true;
        queueMicrotask(()=>{const full=this.backgroundFull;this.backgroundFull=false;this.backgroundScheduled=false;this.runBackground(!full);});
    }
    private runBackground(activityOnly = false): void {
        if (this.unavailable || this.background || this.busy || this.dirty || !this.visible || this.abort.signal.aborted || this.options.editor.querySelector('[data-form=decision-conversation], .kanban__filter-checklist[open], .kanban__filter-more[open]')) return;
        if (document.activeElement?.closest('form') && this.options.editor.contains(document.activeElement)) return;
        const started = Date.now(), operationId = randomUUID(), events=this.eventGeneration;
        const reading = activityOnly ? this.refreshActivity(this.generation) : this.refresh(), generation = this.generation;
        this.background = reading.then(() => {
            if(!activityOnly&&this.alive(generation)&&this.backgroundReadError)this.error('');
        }).catch(error => {
            if (!this.alive(generation)) return;
            this.invalid = this.eventGeneration!==events;
            this.reportRead('ui.background', error, operationId, started);
            this.error(errorText(error, this.ui.label, 'ui.background'),true);
        }).finally(() => {
            this.background = undefined;
            if (this.invalid && !this.busy && !this.dirty && this.visible && !this.abort.signal.aborted) this.refreshInBackground();
        });
    }
    private queryPage(): Promise<KanbanSessionItemPage> {
        const service = this.options.service!;
        return this.query.execution && this.query.execution !== 'all' && service.queryActivity
            ? service.queryActivity(this.boardId, this.query) : service.query(this.boardId, this.query);
    }
    private async refreshActivity(generation: number): Promise<void> {
        if(this.batchVerificationPage){if(!this.batchVerificationCursor)await this.showBatchVerification(generation,true);return;}
        if (this.unavailable || this.loopId || this.loopCatalog) return;
        if(this.board&&(this.recordKind||this.recordId))await this.refreshAttention(generation);
        if (this.item && this.itemId) {await Promise.all([this.loadExecutionSections(generation,this.item,this.itemArchived,this.itemTaskPhase),this.childrenTotal?this.supplement('ui.item.children',generation,()=>this.showChildren(generation,this.childPageCursor),()=>{},'[data-children]'):undefined,(this.item.planning?.execution==='children'||this.operations?.automatic?.state==='running'||operationEntries(this.operations).some(operation => ["running", "unknown","cancelling"].includes(operation.state))) ? this.loadOperations(generation) : undefined]); return;}
        if (!this.board || this.worktreeView || this.recordId || this.recordKind || !this.options.service?.queryActivity) return;
        await this.supplement('ui.activity', generation, () => this.options.service!.queryActivity!(this.boardId, this.query), page => {
            if (page.revision !== this.page?.revision) {this.invalid = true; this.refreshInBackground(); return;}
            if (JSON.stringify(page) === JSON.stringify(this.page)) return;
            const sameGroups=JSON.stringify((page.groups??[]).map(group=>[group.parentId,group.total,group.items.map(item=>item.id)]))===JSON.stringify((this.page.groups??[]).map(group=>[group.parentId,group.total,group.items.map(item=>item.id)]));
            const sameItems = sameGroups && page.total === this.page.total && page.nextCursor === this.page.nextCursor
                && JSON.stringify(page.items.map(item => [item.id,kanbanColumnStatus(item)])) === JSON.stringify(this.page.items.map(item => [item.id,kanbanColumnStatus(item)]));
            this.page = page;
            if (sameItems) {
                const sessions = new Map([...page.items,...page.groups?.flatMap(group=>group.items)??[]].map(item => [item.id, item]));
                for (const slot of this.content().querySelectorAll<HTMLElement>('[data-item-execution]')) {
                    const item=sessions.get(slot.dataset.itemExecution!);if(!item)continue;
                    const html=cardSessionView(this.presentation,item,this.options.sessionUrl);
                    const summary=slot.closest('[data-item-card]')?.querySelector('[data-item-summary]');
                    const status=cardTaskStatus(this.presentation,item,this.board?.items??[],this.options.sessionUrl)+itemMetadata(this.presentation,item,this.board,this.resourceCatalog);
                    if(summary&&summary.innerHTML!==status)summary.innerHTML=status;
                    if (slot.innerHTML !== html) slot.innerHTML = html;
                }
                return;
            }
            preserveBoardScroll(this.content(), () => {this.content().innerHTML = this.ui.boardView(this.board!, page, this.query, true, !!this.options.service?.automationCatalog, this.options.sessionUrl, !!this.options.service?.cancelBoard,!!this.options.service?.boardWorkResources);});
            this.mountHeaderActions();
        });
    }
    private async readDecisionReports(generation:number):Promise<import('@nestos/kanban/contracts').KanbanRecordConversation[]|undefined> {
        if(!this.boardId||!this.options.service?.recordConversations)return;
        let rows:import('@nestos/kanban/contracts').KanbanRecordConversation[]|undefined;
        await this.supplement('ui.decision.reports',generation,()=>this.options.service!.recordConversations!(this.boardId),value=>{rows=value;});
        return rows;
    }
    private async refreshAttention(generation:number):Promise<void> {
        if(this.recordKind==='decision'){
            const page=await this.readRecords();
            if(!this.alive(generation)||this.dirty)return;
            if(JSON.stringify(page)!==JSON.stringify(this.recordPage))await this.showRecords(generation,page);
            return;
        }
        let changed=false;
        const conversations=await this.readDecisionReports(generation);
        if(conversations){const signature=JSON.stringify(conversations);changed=this.conversationSnapshot?.boardId===this.boardId&&this.conversationSnapshot.signature!==signature;this.conversationSnapshot={boardId:this.boardId,signature};}
        await this.refreshDecisionBadge(generation,conversations,true);
        await this.supplement('ui.attention',generation,()=>this.options.service!.overview(this.boardId),overview=>{
            changed=changed||this.attentionRevision!==undefined&&this.attentionRevision!==overview.revision;this.attentionRevision=overview.revision;
            if(this.board)this.board.attention={...overview.attention,decision:this.decisionBadge?.scope===this.decisionBadgeScope()?this.decisionBadge.count:overview.attention?.decision??0,board:overview.attention?.board??0,log:overview.attention?.log??0};
            for(const node of this.content().querySelectorAll<HTMLElement>('[data-context-count]')){
                const count=this.board?.attention?.[node.dataset.contextCount as 'board'|'decision'|'log']??0;
                node.textContent=String(count);node.hidden=count===0;
            }
        });
        if(changed&&!this.dirty&&this.alive(generation)){if(this.recordId)await this.showRecord(this.recordId,generation,conversations);else if(this.recordKind)await this.showRecords(generation,await this.readRecords(conversations));}
    }
    private async refresh(fromNavigation = false): Promise<void> {
        const service = this.options.service, generation = ++this.generation, events = this.eventGeneration;
        if (!service) {this.content().innerHTML = `<p>${escapeHTML(this.ui.label('unavailable'))}</p>`; return;}
        if(this.batchVerificationPage){await this.showBatchVerification(generation);return;}
        if (this.loopCatalog) {await this.showLoopCatalog(generation, events); return;}
        if (this.loopId) {await this.showLoop(generation, events); return;}
        if(this.boardId&&this.itemId&&service.taskSnapshot){await this.refreshTaskSnapshot(generation,events,fromNavigation);return;}
        this.operationStage = 'ui.snapshot';
        const [boards, actor, initialPage, initialItem, records, resources] = await this.readSnapshot(fromNavigation);
        if (!this.alive(generation)) return;
        this.actor = actor;
        if (!this.boardId && !this.recordResource && this.options.initialResource === undefined) this.boardId = boards[0]?.id ?? '';
        if(!this.boardId&&this.recordResource&&boards.length===1){this.boardId=boards[0].id;this.recordKind='decision';}
        this.board = boards.find(board => board.id === this.boardId);
        if(this.board&&this.decisionBadge?.scope===this.decisionBadgeScope())this.board.attention={board:0,log:0,...this.board.attention,decision:this.decisionBadge.count};
        if (this.boardId && !this.board) throw Object.assign(new Error('Board unavailable'), {code: 'BOARD_NOT_FOUND'});
        if(this.query.execution&&this.query.execution!=='all'&&!service.queryActivity) throw Object.assign(new Error('Execution Session projection unavailable'),{code:'EXECUTION_SESSION_UNAVAILABLE'});
        const page = this.board&&!this.worktreeView&&!this.recordKind ? initialPage ?? await this.queryPage() : undefined;
        if (!this.alive(generation)) return;
        this.page = page; this.invalid = events !== this.eventGeneration;
        if (this.options.sidebar) this.options.sidebar.innerHTML = this.ui.navigation(boards, this.boardId);
        this.operationStage = 'ui.render';
        preserveBoardScroll(this.content(), () => {this.content().innerHTML = this.board && page ? this.ui.boardView(this.board, page, this.query, !!service.queryActivity, !!service.automationCatalog, this.options.sessionUrl, !!service.cancelBoard,!!service.boardWorkResources) : this.ui.catalogView(boards);});
        if(!this.boardId&&this.recordResource)this.content().insertAdjacentHTML('afterbegin',`${decisionResourceFilter(this.presentation,this.resourceCatalog,this.recordResource)}<p>${escapeHTML(this.ui.label('projectDecisionBoardHelp'))}</p>`);
        if(this.worktreeView)await this.showWorktrees(generation, resources);
        else if (this.recordKind) await this.showRecords(generation, records);
        if(this.resourceCatalogError)this.error(errorText(this.resourceCatalogError,this.ui.label,'ui.decision.resources'));
        if (!this.alive(generation)) return;
        this.releaseNavigation?.(); this.releaseNavigation = undefined;
        const navigation = this.content().querySelector<HTMLElement>('[data-navigation]');
        if (navigation && !this.options.mountTitleBar) this.releaseNavigation = this.options.mountNavigation?.(navigation);
        if (this.recordId) await this.showRecord(this.recordId, generation);
        else if (this.itemId) await this.showItem(generation, initialItem);
        else if (!this.recordKind&&!this.worktreeView) void this.refreshActivity(generation);
        if(this.recordKind!=='decision'&&this.boardId&&!this.itemId)void this.refreshDecisionBadge(generation);
        this.mountHeaderActions();
        this.operationStage = 'ui.selection'; this.options.selected(this.getActiveResourceId());
    }
    private async showLoopCatalog(generation: number, events: number): Promise<void> {
        this.operationStage = 'ui.loop.catalog';
        const service = this.options.service!, operationId = randomUUID(), started = Date.now();
        const catalog = await service.catalog(), boards = catalog.filter(board=>!isKanbanRecurringRunBoard(board));
        const [rows] = await Promise.all([readLoopCatalog(service, boards, this.abort.signal), boards.length ? this.readRecordResources() : undefined]);
        if (!this.alive(generation)) return;
        this.loopCatalogBoards = boards; this.loopCatalogRows = rows;
        if (this.loopCatalogOffset >= rows.length) this.loopCatalogOffset = 0;
        this.invalid = events !== this.eventGeneration;
        this.options.catalogPrepared?.(catalog);
        this.renderLoopCatalog();
        this.options.selected(LOOP_BOARD_PATH);
        this.presentation.log?.({operationId, stage:'ui.loop.catalog', result:'success', count:rows.length, durationMs:Date.now()-started});
    }
    private renderLoopCatalog(): void {
        const available = this.loopCatalogBoards.filter(board => !board.lifecycle);
        const canCreate = !!this.options.service?.startRecordConversation && (this.options.openLoopCreation ? available.length > 0 : available.length === 1);
        this.content().innerHTML = loopCatalogView(this.presentation, this.loopCatalogRows, {
            boardTab:this.loopCatalogTab, canControl:!!this.options.service, sort:this.decisionSort, offset:this.loopCatalogOffset, canCreate, sessionUrl:this.options.sessionUrl, projectLabel:row=>this.projectSortLabel(row),filters:this.loopFilters,resources:this.resourceCatalog,
        });
        this.mountHeaderActions();
    }
    private async requestLoopCreation(): Promise<void> {
        if (this.options.openLoopCreation) return this.options.openLoopCreation();
        const available = this.loopCatalogBoards.filter(board => !board.lifecycle);
        if (available.length === 1) await this.createDecision(true, available[0].id);
    }
    private async clickLoopCatalog(target: HTMLElement): Promise<boolean> {
        const action = target.dataset.action;
        const board = target.closest<HTMLElement>('[data-decision-board]')?.dataset.decisionBoard;
        if (board && target.dataset.record) {
            const path = `/board/${encodeURIComponent(board)}/@loop/${encodeURIComponent(target.dataset.record)}`;
            if (this.options.navigate) await this.options.navigate(path); else await this.loadResource(path);
            return true;
        }
        if (action === 'decision-sort-column') {this.decisionSort = decisionSort(target.dataset.sort); this.loopCatalogOffset = 0;}
        else if (action === 'loop-catalog-first') this.loopCatalogOffset = 0;
        else if (action === 'loop-catalog-next') this.loopCatalogOffset += LOOP_CATALOG_PAGE_SIZE;
        else if (action === 'loop-catalog-board' || action === 'loop-catalog-decision') {
            this.loopCatalogTab = action === 'loop-catalog-board'; this.loopCatalogOffset = 0;
        } else return false;
        this.renderLoopCatalog();
        return true;
    }
    private async controlLoopRecurrence(target:HTMLElement):Promise<void> {
        const service=this.options.service, boardId=target.closest<HTMLElement>('[data-decision-board]')?.dataset.decisionBoard;
        const row=this.loopCatalogRows.find(row=>row.kind==='record'&&row.sourceBoard.id===boardId&&row.value.id===target.dataset.recurrenceRecord);
        if(!service||!boardId||row?.kind!=='record')return;
        const action=loopRecurrenceAction(row);
        if(!action||target.dataset.action!=='loop-recurrence-'+action)return;
        const stage='ui.record.recurrence.save',key=JSON.stringify([boardId,row.value.id]);
        this.operationStage=stage;
        let editor=this.loopRecurrenceEditors.get(key);
        if(!editor){
            editor=new DecisionRecurrenceEditor(service,this.presentation,()=>{},async()=>{
                this.options.committed?.();
                await this.refresh();
            },(error,id,started)=>this.reportRead(stage,error,id,started),(error,id,started)=>{
                this.reportRead('ui.record.recurrence.refresh',error,id,started);
                this.error(errorText(error,this.ui.label,'ui.record.recurrence.refresh'));
            });
            this.loopRecurrenceEditors.set(key,editor);
        }
        try {
            const record=editor.pending?undefined:await service.record(boardId,row.value.id);
            if(record&&record.recurrenceRevision!==row.value.recurrenceRevision)throw Object.assign(Error('Schedule changed'),{code:'RECURRENCE_REVISION_CONFLICT'});
            await editor.control(boardId,record??row.value,action==='pause'?'paused':'active');
        } finally {
            if(!editor.pending)this.loopRecurrenceEditors.delete(key);
        }
    }
    private async showLoop(generation: number, events = this.eventGeneration): Promise<void> {
        this.operationStage = 'ui.loop.board';
        const service = this.options.service!, boardId = this.boardId, id = this.loopId;
        const operationId = randomUUID(), started = Date.now();
        if (this.loopDraft) {
            const drafts = await service.recordConversations?.(boardId);
            if (!this.alive(generation)) return;
            const draft = drafts?.find(value => value.id === id);
            this.renderLoop({title:draft?.title || this.ui.label('newLoopDecision'), session:draft?.resourceId,
                recordId:draft?.recordId, status:draft && (draft.state === 'confirmed' ? 'confirmed' : 'draft')}, [], events);
            return;
        }
        const [record, page] = await Promise.all([service.record(boardId, id), this.readLoopPage(boardId, id), this.readRecordResources()]);
        if (!this.alive(generation)) return;
        this.loopNext = page?.nextCursor;
        const runs = (page?.items ?? []).filter(run => run.scheduledAt !== undefined)
            .sort((a, b) => b.createdAt - a.createdAt);
        const project=this.loopDecision?.recordId===id&&this.loopDecision.project
            ?this.loopDecision.project:await this.readLoopProject(record);
        if (!this.alive(generation)) return;
        this.renderLoop({title:record.title, recordId:id, record, project, session:record.discussionSessionId,
            content:record.content, rationale:record.rationale, status:record.status},
            runs, events);
        this.presentation.log?.({operationId, stage:'ui.loop.board', result:'success', count:runs.length, durationMs:Date.now()-started});
    }
    private async readLoopProject(record:import('@nestos/kanban/contracts').KanbanProjectRecord):Promise<LoopDecision['project']> {
        const reference=record.externalRefs?.find(ref=>ref.system==='nestos-primary-project')
            ?? record.externalRefs?.find(ref=>ref.system==='nestos-remote-project');
        if(!reference||!this.options.referenceLink)return;
        try{return await this.options.referenceLink({system:'nestos-primary-project',id:reference.id});}
        catch(error){this.reportRead('ui.loop.project',error,randomUUID(),Date.now());}
    }
    private async readLoopPage(boardId: string, id: string): Promise<import('@nestos/kanban/contracts').KanbanRecordExecutionPage | undefined> {
        const service = this.options.service!;
        if (service.recordExecutionPage) return service.recordExecutionPage(boardId, id, {cursor:this.loopCursor, limit:20, includeManagementTasks:'page'});
        if (service.recordExecutions) return {items:await service.recordExecutions(boardId, id, {includeManagementTasks:true}), active:[]};
    }
    private renderLoop(decision: LoopDecision, runs: import('@nestos/kanban/contracts').KanbanRecordExecution[], events?: number): void {
        this.loopDecision = decision;
        this.loopRuns = runs;
        if (events !== undefined) this.invalid = events !== this.eventGeneration;
        const content = this.content();
        content.innerHTML = loopBoardView(this.presentation, decision, runs, this.loopDecisionTab, !!this.loopPrevious.length, !!this.loopNext, this.resourceCatalog);
        this.mountHeaderActions();
        this.options.selected(this.getActiveResourceId());
    }
    private async loadLoopTask(button: HTMLElement): Promise<void> {
        this.operationStage = 'ui.loop.task';
        const {loopBoard, loopItem} = button.dataset;
        const section = button.closest('[data-loop-task]')?.querySelector<HTMLElement>(':scope > [data-loop-task-detail]');
        if (!loopBoard || !loopItem || !section) return;
        if (!section.hidden || section.dataset.loaded) {
            section.hidden = !section.hidden;
            button.setAttribute('aria-expanded', String(!section.hidden));
            return;
        }
        const service = this.options.service!, generation = this.generation, operationId = randomUUID(), started = Date.now();
        const [{item}, children] = await Promise.all([service.item(loopBoard, loopItem), service.query(loopBoard, {parentId:loopItem, view:'all', limit:20})]);
        if (!this.alive(generation) || !section.isConnected) return;
        section.innerHTML = loopTaskDetail(this.presentation, loopBoard, item);
        void this.showLoopTaskLinks(section,loopBoard,item,generation).catch(error=>this.reportRead('ui.loop.task.links',error,operationId,started));
        this.appendLoopChildren(section.querySelector<HTMLElement>('[data-loop-children]')!, loopBoard, children);
        section.dataset.loaded = 'true'; section.hidden = false; button.setAttribute('aria-expanded', 'true');
        this.presentation.log?.({operationId, stage:'ui.loop.task', result:'success', count:children.items.length, durationMs:Date.now()-started});
    }
    private async showLoopTaskLinks(section:HTMLElement,board:string,item:KanbanItem,generation:number):Promise<void> {
        const planning=kanbanTaskType(item)==='coordination'?await this.options.service?.planningSession?.(board,item.id):undefined;
        const refs=item.externalRefs?.filter(ref=>['nestos-work-directory','nestos-worktree','nestos-native-session'].includes(ref.system))??[];
        if(planning?.workDirectory)refs.push(planning.workDirectory);
        const links=await Promise.all(refs.map(ref=>this.options.referenceLink?.(ref)));
        const target=section.querySelector('[data-loop-task-links]');
        if(!target||!this.alive(generation)||!section.isConnected)return;
        const session=planning?.resourceId??planning?.sessionId;
        const caption=escapeHTML(this.ui.label('enterSession'));
        target.innerHTML=(session?`<button type="button" data-session="${escapeAttr(session)}">${caption}</button>`:'')
            +links.flatMap(link=>link?[linkPair(this.presentation,link.href,link.label,link.sessionId)]:[]).join('');
    }
    private appendLoopChildren(element: HTMLElement, board: string, page: import('@nestos/kanban/contracts').KanbanItemPage): void {
        for (const task of page.items) element.insertAdjacentHTML('beforeend', loopTask(this.presentation, board, task.id, task.title, page.boardNumber ? kanbanReference({id:board,number:page.boardNumber},task) : undefined,
            resourceSummary(this.presentation,task.externalRefs,this.resourceCatalog,true)));
        if (page.nextCursor) element.insertAdjacentHTML('beforeend', `<button type="button" data-action="loop-more-children" data-cursor="${escapeAttr(page.nextCursor)}">${escapeHTML(this.ui.label('next'))}</button>`);
    }
    private async moreLoopChildren(button: HTMLElement): Promise<void> {
        this.operationStage = 'ui.loop.children';
        const section = button.closest<HTMLElement>('[data-loop-children]'), service = this.options.service!;
        const board = section?.dataset.loopBoard, item = section?.dataset.loopItem;
        if (!section || !board || !item) return;
        const page = await service.query(board, {parentId:item, view:'all', limit:20, cursor:button.dataset.cursor});
        if (!section.isConnected) return;
        button.remove(); this.appendLoopChildren(section, board, page);
    }
    private async changeLoopPage(action: string): Promise<void> {
        const before = {cursor:this.loopCursor, previous:[...this.loopPrevious], decision:this.loopDecisionTab};
        if (action === 'loop-next' && this.loopNext) {this.loopPrevious.push(this.loopCursor); this.loopCursor = this.loopNext;}
        else if (action === 'loop-previous') this.loopCursor = this.loopPrevious.pop();
        else this.loopDecisionTab = action === 'loop-tab-decision';
        if (this.loopDecisionTab) {this.loopCursor = undefined; this.loopPrevious = [];}
        if (action.startsWith('loop-tab-') && this.loopDecision && before.cursor === this.loopCursor) {
            this.renderLoop(this.loopDecision, this.loopRuns);
            return;
        }
        try {await this.showLoop(this.generation);}
        catch (error) {this.loopCursor = before.cursor; this.loopPrevious = before.previous; this.loopDecisionTab = before.decision; throw error;}
    }
    private initialTaskConsumed=false;
    private async refreshTaskSnapshot(generation:number,events:number,fromNavigation:boolean):Promise<void> {
        const service=this.options.service!,boardId=this.boardId,itemId=this.itemId;
        this.operationStage='ui.item.snapshot';
        const seed=!this.initialTaskConsumed?this.options.initialTask:undefined;
        this.initialTaskConsumed=true;
        const prepared=seed?.boardId===boardId&&seed.itemId===itemId&&seed.code!=='STARTUP_SOURCE_UNAVAILABLE'?seed:undefined;
        const includeSidebar=this.options.includeTaskSidebar?.()!==false &&
            (fromNavigation || !this.options.catalogPrepared || !!this.options.sidebar);
        const snapshot=await (prepared?readTaskSection<KanbanTaskSnapshot>(prepared):includeSidebar
            ? service.taskSnapshot!(boardId,itemId):service.taskSnapshot!(boardId,itemId,{includeSidebar:false}));
        if(!this.alive(generation))return;
        const board=snapshot.boards.find(row=>row.id===boardId);
        if(!board||snapshot.detail.item.id!==itemId)throw Object.assign(Error('Task snapshot scope mismatch'),{code:'ITEM_NOT_FOUND'});
        this.board=board;this.actor=snapshot.actor;this.page=undefined;this.invalid=events!==this.eventGeneration;
        this.resources.accept(snapshot.resources?.value,snapshot.resources?.code);
        if(snapshot.sidebarIncluded!==false)this.options.catalogPrepared?.(snapshot.boards);
        if(this.options.sidebar)this.options.sidebar.innerHTML=this.ui.navigation(snapshot.boards,boardId);
        await this.showItem(generation,snapshot.detail,snapshot);
        if(this.resourceCatalogError)this.error(errorText(this.resourceCatalogError,this.ui.label,'ui.decision.resources'));
        if(this.alive(generation))this.mountHeaderActions();
    }
    private readSnapshot(fromNavigation: boolean) {
        const service = this.options.service!;
        if(this.recordKind==='decision'&&this.boardId&&service.decisionSnapshot)return this.readDecisionSnapshot(true).then(snapshot=>[snapshot.boards??[],undefined,undefined,undefined,snapshot.page,undefined] as const);
        const catalogRequest = this.readCatalog(fromNavigation), context = this.worktreeView || this.recordKind;
        const pageRequest = this.boardId && !context ? this.queryPage() : undefined;
        const itemRequest = this.boardId && this.itemId ? service.item(this.boardId, this.itemId) : undefined;
        const actorRequest = this.itemId || this.options.initialResource === undefined ? service.currentPrincipal() : undefined;
        const recordsRequest = this.recordKind ? this.readRecords() : undefined;
        const resourcesRequest = this.worktreeView ? this.readWorktrees() : undefined;
        const resourceCatalogRequest=(!context&&(this.boardId||this.options.initialResource===undefined))||this.recordKind==='decision'||this.recordId||this.itemId||!this.boardId&&this.recordResource?this.readRecordResources():undefined;
        return Promise.all([catalogRequest, actorRequest, pageRequest, itemRequest, recordsRequest, resourcesRequest,resourceCatalogRequest]);
    }
    private readRecordResources() {return this.resources.read();}
    private readCatalog(fromNavigation: boolean) {
        const service = this.options.service!, context = this.worktreeView || this.recordKind;
        const projected = fromNavigation && !this.invalid && context ? this.options.getBoardSnapshot?.(this.boardId) : undefined;
        if (projected?.id === this.boardId) return Promise.resolve([structuredClone(projected)]);
        return service.catalog?.() ?? service.list();
    }
    private async showItem(generation = this.generation, loaded?: Awaited<ReturnType<NonNullable<KanbanUIOptions['service']>['item']>>,snapshot?:KanbanTaskSnapshot): Promise<void> {
        const service = this.options.service;
        if (!service || !this.board || !this.itemId) return;
        this.operationStage='ui.item.load';
        const [detail]=await Promise.all([loaded??service.item(this.boardId,this.itemId),
            !snapshot&&!this.resourceCatalog&&!this.resourceCatalogError?this.readRecordResources():undefined]);
        const {item,archive,task}=detail;
        if (!this.alive(generation)) return;
        this.operationStage='ui.item.render';
        if(this.item?.id!==item.id){this.operations=undefined;this.workResourceSnapshot=undefined;}
        const referencesChanged = this.item?.id === item.id && JSON.stringify(this.item.externalRefs) !== JSON.stringify(item.externalRefs);
        if(referencesChanged&&snapshot)this.workResourceSnapshot=undefined;
        if (this.itemResourceCatalog!==this.resourceCatalog || !this.drawer.open || this.itemArchived !== !!archive || !sameGroupDetails(this.item,item)&&JSON.stringify(this.item) !== JSON.stringify(item)) this.drawer.show(this.ui.detailView(this.board, item, this.actor, !!archive, [], !!service.executionSession, this.options.reviewGuidance?.(this.board, item), !!service.itemOperations&&item.planning?.execution!=='children' && !archive && (this.options.itemOperationsAvailable?.(this.board, item) ?? true), task ?? projectKanbanTask(item), !!service.fixTask, this.resourceCatalog, !!this.options.openTaskDiscussion), 'item:' + item.id);
        this.itemResourceCatalog=this.resourceCatalog;
        this.item = item; this.itemArchived = !!archive;
        this.observePlanningRetry(item);
        this.renderPlanningRetry();
        const projection=task??projectKanbanTask(item);
        this.itemTaskPhase=projection.phase;
        this.setSection('[data-item-diagnostic]', isKanbanHumanChecklistTask(this.board,item)&&['backlog','open'].includes(item.status)&&!item.blocked
            ? `<span role="status">${escapeHTML(this.ui.label('manualTask.pending'))}</span>`
            : itemOverviewStatus(this.presentation,item,projection,this.board.items));
        this.loadItemSections(generation, item, !!archive || item.deletedAt !== undefined,projection.phase,snapshot);
        const resources = this.panel().querySelector<HTMLDetailsElement>('[data-work-resources]');
        if (referencesChanged && resources&&!snapshot) {
            resources.dataset.associationRevision = String(Number(resources.dataset.associationRevision ?? 0) + 1);
            delete resources.dataset.loaded; if (resources.open||resources.hasAttribute('data-resource-table')) void this.loadWorkResources(false, true);
        }
        this.options.selected(this.getActiveResourceId());
    }
    private loadItemSections(generation: number, item: KanbanItem, archived: boolean,phase:ReturnType<typeof projectKanbanTask>['phase'],snapshot?:KanbanTaskSnapshot): void {
        const service = this.options.service!, boardId = this.boardId;
        if(!service.restartTask)this.panel().querySelector('[data-action="task-restart"]')?.remove();
        if (item.status === 'cancelled') void this.supplement('ui.item.successors', generation,
            () => snapshot?readTaskSection(snapshot.successors):service.query(boardId,{view:'all',restartedFrom:item.id,limit:50}), page => {
                this.setSection('[data-restarted-items]',page.items.length ? `<p>${escapeHTML(this.ui.label('restartedAs'))}: ${page.items.map(row=>`<button type="button" data-item="${escapeAttr(row.id)}">${escapeHTML(kanbanReference(this.board!,row)+' · '+row.title)}</button>`).join(' ')}</p>` : '');
            },'[data-restarted-items]');
        if(service.executionSession&&item.planning?.execution!=='children' && !this.panel().querySelector('[data-related-sessions]'))
            this.setSection('[data-related-sessions-section]', `<details data-related-sessions><summary>${escapeHTML(this.ui.label('relatedSessions'))}</summary><button type="button" data-action="refresh-related-sessions">${escapeHTML(this.ui.label('refresh'))}</button><div data-related-sessions-body></div></details>`);
        if (service.workResources) {
            const resources = this.panel().querySelector<HTMLDetailsElement>('[data-work-resources]');
            const group=item.planning?.execution==='children';
            if (!resources) this.setSection('[data-work-resource-section]',group?`<section data-work-resources data-resource-table><div class="kanban__actions"><button type="button" data-action="inspect-work-resources">${escapeHTML(this.ui.label('inspectWorkResources'))}</button>${service.openTaskCommunication?`<button type="button" data-action="open-task-communication" data-communication-item="${escapeAttr(item.id)}">${escapeHTML(this.ui.label('openCoordinationConversation'))}</button>`:''}</div><div data-work-resource-body></div></section>`:`<details data-work-resources><summary>${escapeHTML(this.ui.label('workResourceTitle'))}</summary><div class="kanban__actions"><button type="button" data-action="refresh-work-resources">${escapeHTML(this.ui.label('refresh'))}</button><button type="button" data-action="inspect-work-resources">${escapeHTML(this.ui.label('inspectWorkResources'))}</button></div><div data-work-resource-body></div></details>`);
            if(group){this.setSection('[data-finalization-status]',finalizationStatus(this.presentation,this.operations,this.workResourceSnapshot?.rows));void this.loadWorkResources(false,!!snapshot,snapshot);}
        }
        const fixes=this.panel().querySelector<HTMLDetailsElement>('[data-item-fixes]');
        if(fixes){fixes.hidden=!service.taskFixes;if(fixes.open)this.loadTaskFixes(generation,item);}
        if(this.panel().querySelector<HTMLDetailsElement>('[data-item-comments]')?.open)this.loadComments(generation,item);
        if(this.panel().querySelector<HTMLDetailsElement>('[data-item-history]')?.open)this.loadItemHistory(generation,item);
        void this.loadOperations(generation,snapshot);
        void this.loadExecutionSections(generation, item, archived, phase,snapshot,true);
        if (!service.executionSession) this.loadReferenceSection(generation, item);
        void this.supplement('ui.item.children', generation, () => this.showChildren(generation,undefined,snapshot), () => {}, '[data-children]');
    }
    private readItemEvents(item:KanbanItem):Promise<import('@nestos/kanban/contracts').KanbanEvent[]> {
        const key=this.boardId+'/'+item.id+'/'+item.revision;
        if(this.eventRead?.key===key)return this.eventRead.promise;
        const promise=this.options.service!.events(this.boardId,'latest',200).catch(error=>{if(this.eventRead?.promise===promise)this.eventRead=undefined;throw error;});
        this.eventRead={key,promise};return promise;
    }
    private loadComments(generation:number,item:KanbanItem,updateHistory=false):Promise<void> {
        return this.supplement('ui.item.comments',generation,()=>this.readItemEvents(item),events=>{
            const own=events.filter(event=>event.itemId===item.id);
            this.setSection('[data-comments-list]',commentsView(this.presentation,own)+(events[0]?.sequence>1?this.ui.button('comments-earlier','earlierComments'):''));
            if(updateHistory&&this.panel().querySelector<HTMLDetailsElement>('[data-item-history]')?.open)this.setSection('[data-item-events]',this.ui.itemEventsView(own.reverse()));
        },'[data-comments-list]');
    }
    private loadItemHistory(generation: number, item: KanbanItem): void {
        const service=this.options.service!,boardId=this.boardId;
        const details=this.panel().querySelector<HTMLDetailsElement>('[data-item-history]');
        if(!details?.open||details.dataset.readGeneration===String(generation))return;
        details.dataset.readGeneration=String(generation);
        void this.supplement('ui.item.events', generation, () => this.readItemEvents(item), events => {
            this.setSection('[data-item-events]', this.ui.itemEventsView(events.filter(event => event.itemId === item.id).reverse()));
        }, '[data-item-events]');
        void this.supplement('ui.item.records', generation, () => service.records(boardId, {itemId: item.id, limit: 10}), records => {
            this.setSection('[data-related-records]', `<h4>${escapeHTML(this.ui.label('relatedRecords'))} (${records.total})</h4>${this.ui.recordLinks(records, this.board!)}<div class="kanban__actions">${this.ui.button('new-log', 'newLog')}${this.ui.button('new-decision', 'newDecision')}</div>`);
        }, '[data-related-records]');
    }
    private loadTaskFixes(generation:number,item:KanbanItem):void {
        const service=this.options.service!,boardId=this.boardId,details=this.panel().querySelector<HTMLDetailsElement>('[data-item-fixes]');
        if(!service.taskFixes||!details?.open||details.dataset.readGeneration===String(generation))return;
        details.dataset.readGeneration=String(generation);
        void this.supplement('ui.item.fixes',generation,()=>service.taskFixes!(boardId,item.id),fixes=>{
            this.setSection('[data-task-fixes]',fixes.length?fixes.map(fix=>`<p>${escapeHTML(this.ui.label('fixState.'+fix.state))}${fix.code?' · '+escapeHTML(fix.code):''} ${service.cancelFix&&!['accepted','cancelled'].includes(fix.state)?`<button type="button" data-action="cancel-fix" data-fix-id="${escapeAttr(fix.id)}">${escapeHTML(this.ui.label('cancelFix'))}</button>`:''}</p>`).join(''):`<p>${escapeHTML(this.ui.label('none'))}</p>`);
        },'[data-task-fixes]');
    }
    private configurationReloadButton(session:import('@nestos/kanban/contracts').KanbanExecutionSession|undefined,archived:boolean,closed=false):string {
        if(archived||closed||!session?.resourceId||!this.options.service?.reloadTaskConfiguration)return '';
        const key=JSON.stringify([this.boardId,this.item?.id,session.sessionId]);
        const revision=this.configurationReload?.key===key?this.configurationReload.revision:undefined;
        return `<div class="kanban__actions"><button type="button" data-action="reload-task-configuration" data-configuration-session="${escapeAttr(session.sessionId)}" title="${escapeAttr(this.ui.label('reloadTaskConfigurationHelp'))}">${escapeHTML(this.ui.label('reloadTaskConfiguration'))}</button><span role="status" data-configuration-status>${revision?escapeHTML(this.configurationReloadFeedback(revision)):''}</span></div>${this.options.service.checkTaskConfiguration?`<details><summary>${escapeHTML(this.ui.label('taskConfigurationDetails'))}</summary><button type="button" data-action="check-task-configuration">${escapeHTML(this.ui.label('checkTaskConfiguration'))}</button><p data-configuration-receipt role="status"></p></details>`:''}`;
    }
    private configurationReloadFeedback(revision:string):string {
        return this.ui.label('reloadTaskConfigurationQueued')+' · '+revision.slice(0,12);
    }
    private async reloadConfiguration(target:HTMLElement,itemId:string,send:NonNullable<import('@nestos/kanban/contracts').KanbanClient['reloadTaskConfiguration']>,purpose?:'report-handoff'):Promise<void>{
        this.operationStage='ui.task.configuration.reload';
        const started=Date.now(),sessionId=target.dataset.configurationSession!,boardId=this.boardId;
        const key=JSON.stringify([boardId,itemId,sessionId,...purpose?[purpose]:[]]);
        const existing=this.configurationReload;
        const state=existing?.key===key&&!existing.revision?existing:{key,operationId:randomUUID()};
        this.configurationReload=state;
        const {revision}=await send(boardId,{itemId,sessionId,operationId:state.operationId,...(purpose?{purpose}:{})});
        state.revision=revision;
        this.presentation.log?.({stage:this.operationStage,operationId:state.operationId,result:'success',durationMs:Date.now()-started});
        const feedback=target.parentElement?.querySelector('[data-configuration-status]');
        if(feedback)feedback.textContent=this.configurationReloadFeedback(revision);
    }
    private async checkTaskConfiguration(target:HTMLElement,itemId:string):Promise<void>{
        const service=this.options.service!,slot=target.parentElement?.querySelector('[data-configuration-receipt]');
        if(!slot||!service.checkTaskConfiguration)return;
        this.operationStage='ui.task.configuration.inspect';
        const status=await service.checkTaskConfiguration(this.boardId,itemId);
        if(slot.isConnected)slot.textContent=this.presentation.text('taskConfigurationStatus.'+status.state,{
            current:status.currentRevision.slice(0,12),notified:status.notifiedRevision?.slice(0,12)??'',read:status.readRevision?.slice(0,12)??''});
    }
    private async inspectReportRecovery(target:HTMLElement,itemId:string,action:string):Promise<boolean>{
        const service=this.options.service!,section=target.closest<HTMLElement>('[data-report-handoff]'),state=this.recovery;
        if(!section||!state?.reportHandoff)return false;
        this.operationStage='ui.task.report.inspect';
        if(action==='report-check-receipt'){
            let fresh=await service.taskRecovery!(this.boardId,itemId);
            const pending=fresh.reportHandoff?.receipt;
            if(pending?.state==='pending'&&pending.code!=='REPORT_HANDOFF_SETTLEMENT_PENDING'&&fresh.reportHandoff?.canRecheck&&service.recoverTask){
                const outcome=await service.recoverTask(this.boardId,{itemId,operationId:pending.operationId,
                    expectedRevision:fresh.revision,action:'reconcile-report'});
                fresh=await service.taskRecovery!(this.boardId,itemId);
                if(outcome?.code&&fresh.reportHandoff?.receipt)fresh.reportHandoff.receipt={...fresh.reportHandoff.receipt,code:outcome.code};
            }
            this.recovery=fresh;
            const receipt=fresh.reportReceipt??fresh.reportHandoff?.receipt;
            section.querySelector('[data-report-receipt]')!.innerHTML=reportReceiptView(this.presentation,receipt);
            section.querySelector('[data-recovery-status]')!.textContent=this.ui.label(receipt?'reportReceipt.'+receipt.state:'reportReceiptRefreshed');
            if(receipt?.state==='accepted')target.hidden=true;
            if(receipt?.state==='blocked'){target.dataset.action='report-resolve';target.textContent=this.ui.label('reportResolve');}
            return true;
        }
        if(action==='report-organize'&&service.reloadTaskConfiguration&&state.sessionId){
            target.dataset.configurationSession=state.sessionId;
            await this.reloadConfiguration(target,itemId,service.reloadTaskConfiguration.bind(service),'report-handoff');
            section.querySelector('[data-recovery-status]')!.textContent=this.ui.label('reportOrganizeQueued');
            target.dataset.action='report-resolve';target.textContent=this.ui.label('reportResolve');
            return true;
        }
        if(action!=='report-resolve'||!service.inspectTaskReports)return false;
        const usage=await service.inspectTaskReports(this.boardId,itemId);
        section.querySelector('[data-report-usage]')!.innerHTML=reportUsageView(this.presentation,usage);
        if(usage.files<=usage.maxFiles&&usage.bytes<=usage.maxBytes)return false;
        section.querySelector<HTMLDetailsElement>('[data-report-details]')!.open=true;
        section.querySelector('[data-recovery-status]')!.textContent=this.ui.label('reportOverLimit');
        if(service.reloadTaskConfiguration&&state.sessionId){
            target.dataset.action='report-organize';target.textContent=this.ui.label('reportOrganize');
        }
        return true;
    }
    private async loadExecutionSections(generation: number, item: KanbanItem, archived: boolean, phase:ReturnType<typeof projectKanbanTask>['phase'],snapshot?:KanbanTaskSnapshot,references=false): Promise<void> {
        const service = this.options.service!, boardId = this.boardId, reads: Promise<void>[] = [];
        const closed=['completed','cancelled'].includes(item.status);
        if(kanbanTaskType(item)==='coordination')reads.push(this.supplement('ui.item.coordination',generation,()=>snapshot&&service.planningSession?readTaskSection(snapshot.planning):service.planningSession?.(boardId,item.id)??Promise.resolve(undefined),session=>{
            this.updateItemActivity(item,session?.lastActivityAt);
            const id=session?.resourceId??session?.sessionId;
            const communication=!id&&service.openTaskCoordination&&!archived&&!closed?`<button type="button" data-action="open-task-coordination">${escapeHTML(this.ui.label('openCoordinationConversation'))}</button>`:'';
            this.setSection('[data-execution-session]',session?this.ui.executionSessionView({current:session,history:[]},this.options.sessionUrl)+this.configurationReloadButton(session,archived,closed):'');
            const controls=`<div class="kanban__actions">${service.recordDelivery&&!archived?`<button type="button" data-action="edit-decision-delivery" title="${escapeAttr(this.ui.label('deliveryOptionsEffect'))}">${escapeHTML(this.ui.label('verificationMode'))}</button>`:''}${projectKanbanTask(item).actions.includes('cancel')?`<button type="button" data-action="task-cancel">${escapeHTML(this.ui.label('taskAction.cancel'))}</button>`:''}</div><section data-decision-delivery-editor></section>`;
            this.setSection('[data-coordination-details]',controls+communication+(id?`${coordinationStatus(this.ui.label,session?.coordination)}${(session?.coordination?.suggestions??[]).filter(()=>!closed).map(suggestion=>`<p><button type="button" data-item="${escapeAttr(suggestion.itemId)}">${escapeHTML(this.ui.label('operationAction.'+suggestion.action))}</button> ${escapeHTML(suggestion.reason)}</p>`).join('')}`:''));
            this.setSection('[data-coordination-summary]',id&&session?.coordination?.summary?`<strong>${escapeHTML(this.ui.label('coordinationSession'))}</strong><p>${escapeHTML(session.coordination.summary)}</p>`:'');
        },'[data-execution-session]'));
        if(service.executionSession&&kanbanTaskType(item)==='execution')reads.push(this.supplement('ui.item.session', generation, () => snapshot?readTaskSection(snapshot.execution):service.executionSession!(boardId, item.id), execution => {
            this.updateItemActivity(item,execution.current?.lastActivityAt);
            this.setSection('[data-execution-session]', this.ui.executionSessionView(execution, this.options.sessionUrl, phase==='waiting-input')+this.configurationReloadButton(execution.current,archived,closed));
            if(execution.current&&item.issues?.some(issue=>issue.type==='clarification'&&!issue.resolvedBy))this.linkClarification(execution.current.resourceId??execution.current.sessionId);
            if (references) this.loadReferenceSection(generation, item, new Set(execution.history.map(binding => binding.sessionId)));
        }, '[data-execution-session]'));
        const coordination=kanbanTaskType(item)==='coordination';
        const canRecover=coordination?item.analysis?.state==='failed':['error','unknown'].includes(phase);
        if(service.taskRecovery&&!archived&&canRecover)reads.push(this.supplement('ui.item.recovery',generation,()=>snapshot?readTaskSection(snapshot.recovery):service.taskRecovery!(boardId,item.id),recovery=>{this.recovery=recovery;this.setSection('[data-task-recovery]',coordination&&!recovery.harnessReselection?'':recoveryView(this.presentation,recovery,this.options.sessionUrl,!!service.inspectTaskReports,!!service.openTaskRecovery,{issues:item.issues,canFix:!!service.fixTask,canReply:!!service.replyTask}));},'[data-task-recovery]'));
        else {this.recovery=undefined;this.setSection('[data-task-recovery]','');}
        await Promise.all(reads);
    }
    private updateItemActivity(item:KanbanItem,at?:number):void {
        if(this.item?.id!==item.id||!Number.isFinite(at)||at!<=0||at!>8_640_000_000_000_000)return;
        this.setSection('[data-item-header-time]',entityTime(this.presentation,item.createdAt,item.updatedAt,at));
    }
    private linkClarification(id:string):void {
        const label=this.panel().querySelector('[data-task-phase="waiting-input"] [data-task-label]');
        if(label)label.innerHTML=sessionLink(this.presentation,id,this.ui.label('taskPhase.waiting-input'),this.options.sessionUrl?.(id));
    }
    private async loadOperations(generation: number,snapshot?:KanbanTaskSnapshot): Promise<void> {
        const service = this.options.service, item = this.item;
        if (!service?.itemOperations || !item || !this.panel().querySelector('[data-item-operations], [data-group-finalization]')) return;
        await this.supplement('ui.item.operations', generation, () => snapshot?readTaskSection(snapshot.operations):service.itemOperations!(this.boardId, item.id), view => {
            this.renderOperations(view);
            this.setSection('[data-finalization-status]',finalizationStatus(this.presentation,view,this.workResourceSnapshot?.rows));
        }, this.panel().querySelector('[data-group-finalization]')?'[data-finalization-status]':'[data-item-operations]');
    }
    private renderOperations(view:KanbanItemOperations):void {
        this.operations=view;
        const panel=this.panel(),url=this.options.sessionUrl;
        this.setSection('[data-active-delivery-session]',activeDeliverySessions(this.presentation,view,url));
        this.setSection('[data-item-operations]',panel.querySelector('[data-group-finalization]')&&!view.scopes&&!view.plugins?'':itemOperationsView(this.presentation,view,url,!!panel.querySelector('[data-review-operations]')));
    }
    private async submitOperation(form: HTMLFormElement, data: FormData, binding: boolean, skip=false, cancel=false, reconcile=false): Promise<void> {
        const service = this.options.service!, boardId = this.boardId, action = form.dataset.operation!, itemId = this.item!.id;
        const scopeId=form.closest<HTMLElement>('[data-operation-scope]')?.dataset.operationScope;
        const pluginId=form.dataset.pluginId;
        const request = {...(pluginId?{pluginId}:{}),operationId: form.dataset.resourceId!, itemId, action, expectedRevision: form.dataset.revision!,...(scopeId?{scopeId}:{})};
        const entryId = form.closest<HTMLElement>('[data-operation-id]')?.dataset.operationId ?? action;
        const entry = scopeOperationView(this.operations,scopeId,pluginId)?.operations.find(operation => operation.id === entryId);
        this.operationStage = binding ? 'ui.operation.bind' : reconcile?'ui.operation.reconcile':cancel?'ui.operation.cancel':skip?'ui.operation.skip':'ui.operation.start';
        const label=reconcile?entry?.recovery?.label??this.ui.label('operationReconcile'):entry?.runLabel??entry?.label??this.ui.label(binding?'operationConfigure':'operationsTitle');
        const feedback=operationFeedback(form,this.presentation,cancel||skip?this.ui.label(cancel?'operationCancel':'operationSkip')+' · '+label:label);
        let view:KanbanItemOperations | undefined;
        try {
            view = binding ? await service.bindItemOperation!(boardId, {...request, target: JSON.parse(value(data, 'target'))})
            : await service.runItemOperation!(boardId, {...request,confirmed:data.has('confirmed'),...(reconcile?{reconcile:{runId:form.dataset.runId!}}:{}),...(cancel?{action:'cancel',cancel:{runId:form.dataset.runId!}}:{}),...(skip?{action:'skip',skip:{action,reason:value(data,'skip-reason'),affected:JSON.parse(form.dataset.affected!)}}:{}),...(data.has('follow-up')?{followUp:value(data,'follow-up')} : {}),
                selections: Object.fromEntries((reconcile?[]:entry?.fields ?? []).map(field => [field.id, value(data, 'choice-' + field.id)]))});
        } catch(error){
            if((error as {outcome?:string})?.outcome==='unknown'&&!binding&&!skip&&!cancel&&!reconcile&&entryId===action)
                view=await this.readOperationReceipt(boardId,request);
            if(!view) {
                await this.reportOperationSubmissionError(form,error,feedback);
                throw error;
            }
        } finally {feedback.finish();}
        if(this.abort.signal.aborted||boardId!==this.boardId||itemId!==this.item?.id)return;
        this.dirty = false; this.renderOperations(view); this.options.committed?.();
        this.options.changed?.();
        const result = scopeOperationView(view,scopeId,pluginId)?.operations.find(operation => operation.id === entryId);
        if (!binding && entry?.inspectWorkResources) await this.loadWorkResources(false, true);
        else if (!binding && (result?.state === 'succeeded'||result?.state==='skipped'||result?.state==='cancelled')) await this.refresh();
        if (!binding && !skip && !cancel && !reconcile && entry?.openSessionOnRun && result?.sessionId) await this.options.openSession(result.sessionId);
    }
    private async reportOperationSubmissionError(form:HTMLFormElement,error:unknown,feedback:ReturnType<typeof operationFeedback>):Promise<void> {
        const {code,outcome}=(error??{}) as {code?:string;outcome?:string};
        feedback.fail(errorText(error,this.ui.label,this.operationStage),code==='OPERATION_WORKSPACE_BUSY');
        if(outcome==='unknown'||!['OPERATION_SOURCE_CHANGED_REANALYZE','OPERATION_TARGET_CHANGED_REANALYZE','OPERATION_STALE_REFRESH'].includes(code??''))return;
        form.querySelectorAll<HTMLInputElement>('input[type=checkbox]').forEach(input=>{input.checked=false;});
        form.querySelectorAll<HTMLSelectElement>('select').forEach(select=>{select.value='';});
        this.dirty=false;await this.loadOperations(this.generation);
    }
    private async readOperationReceipt(boardId:string,request:Pick<KanbanItemOperationRequest,'itemId'|'operationId'|'scopeId'|'pluginId'>):Promise<KanbanItemOperations|undefined> {
        const started=Date.now(),stage='ui.operation.receipt';
        try {
            const view=await this.options.service?.itemOperations?.(boardId,request.itemId);
            const scope=scopeOperationView(view,request.scopeId,request.pluginId);
            if(scope?.operations.some(row=>row.runId===request.operationId)||scope?.history?.some(row=>row.runId===request.operationId)) {
                try {this.presentation.log?.({operationId:request.operationId,stage,result:'success',durationMs:Date.now()-started});} catch { /* The receipt is still valid. */ }
                return view;
            }
            this.reportRead(stage,{code:'OPERATION_RECEIPT_UNCONFIRMED'},request.operationId,started);
        } catch(error) {this.reportRead(stage,error,request.operationId,started);}
    }
    private loadReferenceSection(generation: number, item: KanbanItem, skip?: Set<string>): void {
        void this.supplement('ui.item.references', generation, () => this.showReferenceLinks(item.externalRefs ?? [], generation, skip), () => {}, '[data-reference-links]');
    }
    private async supplement<T>(stage: string, generation: number, read: () => Promise<T>, apply: (value: T) => void, selector?: string): Promise<void> {
        const started = Date.now(), operationId = randomUUID();
        try {
            const value = await read();
            if (!this.alive(generation) || this.dirty) return;
            const slot = selector ? this.panel().querySelector(selector) : undefined;
            for (const notice of slot?.querySelectorAll<HTMLElement>('[data-read-error]') ?? []) if (notice.dataset.readStage === stage) notice.remove();
            apply(value);
            try {this.presentation.log?.({operationId, stage, result: 'success', durationMs: Date.now() - started});} catch { /* Diagnostics cannot change a read result. */ }
        } catch (error) {
            if (!this.alive(generation)) return;
            this.reportRead(stage, error, operationId, started);
            const slot = selector ? this.panel().querySelector(selector) : undefined;
            if (slot) {
                const notice = slot.querySelector<HTMLElement>('[data-read-error]') ?? document.createElement('div'); notice.setAttribute('role', 'alert'); notice.setAttribute('data-read-error', ''); notice.dataset.readStage = stage;
                notice.innerHTML = `<p>${escapeHTML(this.ui.label(readFailureLabel(stage)))} · ${escapeHTML(errorText(error, this.ui.label, stage))}</p><button type="button" data-action="retry-read-section" data-read-stage="${escapeAttr(stage)}">${escapeHTML(this.ui.label('retryRead'))}</button>`; if (!notice.parentElement) slot.append(notice);
            }
            else this.error(errorText(error, this.ui.label, stage));
        }
    }
    private setSection(selector: string, html: string): void {
        const slot = this.panel().querySelector(selector);
        if (slot && slot.innerHTML !== html) {if(this.hints.anchor&&slot.contains(this.hints.anchor))this.hints.close();slot.innerHTML = html;}
    }
    private reportRead(stage: string, error: unknown, operationId = randomUUID(), started = Date.now()): void {
        const raw = (error as {code?: unknown})?.code;
        try {this.presentation.log?.({operationId, stage, result: 'failure', ...failureDetails(error), code: typeof raw === 'string' && /^[A-Z][A-Z0-9_]{0,79}$/.test(raw) ? raw : 'KANBAN_OPERATION_FAILED', durationMs: Date.now() - started});} catch { /* Diagnostics cannot change a read result. */ }
    }
    private async showChildren(generation: number, cursor?: string,snapshot?:KanbanTaskSnapshot): Promise<void> {
        const {service} = this.options, item = this.item, board = this.board;
        if (!service || !item || !board || !childType(board, item)) return;
        if(this.childPageItemId!==item.id){cursor=undefined;this.childPageItemId=item.id;}this.childPageCursor=cursor;
        const query = {parentId: item.id, view: 'all' as const, sort: 'unfinished-number-asc' as const, limit: 50, ...(cursor ? {cursor} : {})};
        let page;try{page=await (snapshot?readTaskSection(snapshot.children):service.queryActivity?.(board.id,query)??service.query(board.id,query));}
        catch(error){if(cursor&&(error as {code?:string}).code==='CURSOR_STALE'){await this.showChildren(generation);return;}throw error;}
        if(!this.alive(generation)||this.item?.id!==item.id)return;this.childrenTotal=page.total;
        this.setSection('[data-children-progress]',childrenProgressView(this.presentation,page,this.options.sessionUrl));
        this.setSection('[data-child-approvals]',childrenApprovalsView(this.presentation,page));
        if(page.parentTask)this.setSection('[data-detail-actions]',taskControls(this.presentation,{...page.parentTask,actions:page.parentTask.actions.filter(action=>['run','pause','resume'].includes(action))})||taskIndicator(this.presentation,page.parentTask));
        if(item.planning?.execution==='children'&&page.parentTask)this.setSection('[data-item-diagnostic]',itemOverviewStatus(this.presentation,item,page.parentTask,board.items));
        const slot=this.panel().querySelector<HTMLElement>('[data-children]');
        if(slot)updateChildrenSection(slot,childrenView(this.presentation,board,page,cursor,item.planning?.execution!=='children'&&!['completed','cancelled'].includes(item.status)&&!item.closedAt,this.options.sessionUrl,item.externalRefs));
    }
    private async readWorktrees(): Promise<import('@nestos/kanban/contracts').KanbanBoardWorkResourcePage> {
        const read=this.options.service?.boardWorkResources;
        if(!read)throw Object.assign(new Error('Resource catalog unavailable'),{code:'WORK_RESOURCE_CATALOG_UNAVAILABLE'});
        return read(this.boardId,{limit:30,cursor:this.worktreeCursor,includeCleaned:this.includeCleanedWorktrees});
    }
    private async showWorktrees(generation=this.generation, loaded?: import('@nestos/kanban/contracts').KanbanBoardWorkResourcePage):Promise<void>{
        const page=loaded ?? await this.readWorktrees();
        if(!this.alive(generation))return;this.worktreePage=page;
        if(this.board)this.content().innerHTML=boardWorkResourcesView(this.presentation,this.board,page,this.includeCleanedWorktrees,!!this.worktreeCursor);
    }
    private async inspectBoardResource(target:HTMLElement):Promise<void>{
        const row=this.worktreePage?.items.find(row=>row.id===target.dataset.resource),read=this.options.service?.workResources;
        if(!row||!read||!this.board)return;
        const resources=await read(this.boardId,row.itemId,{inspect:true,resourceId:row.id}),resource=resources.find(resource=>resource.id===row.id);
        if(!resource)throw Object.assign(new Error('Resource association missing'),{code:'WORKTREE_NOT_ASSOCIATED'});
        Object.assign(row,resource);const node=[...this.content().querySelectorAll<HTMLElement>('[data-board-work-resource]')].find(node=>node.dataset.boardWorkResource===row.id);
        if(node)node.outerHTML=boardResourceRow(this.presentation,this.board,row);
    }
    private async readRecords(conversations?:import('@nestos/kanban/contracts').KanbanRecordConversation[]): Promise<import('@nestos/kanban/contracts').KanbanRecordPage> {
        const boardId = this.boardId, kind = this.recordKind!, cursor = this.recordCursor, includeArchived = false;
        const resource=kind==='decision'&&this.decisionFilters.resources===undefined?this.recordResource:undefined;
        if(kind==='decision'){
            if(this.options.service!.decisionSnapshot)return (await this.readDecisionSnapshot(false)).page;
            const sort=this.recordDecisionSort;
            if(sort.startsWith('project-')&&!this.resourceCatalog&&!this.resourceCatalogError)await this.readRecordResources();
            const started=Date.now(),report=(error:unknown)=>this.reportRead('ui.record.conversations',error,randomUUID(),started);
            try{return await readDecisionTablePage(this.options.service!,boardId,resource,cursor,report,conversations,sort,false,false,row=>this.projectSortLabel(row),this.decisionFilters);}
            catch(error){if((error as {code?:string})?.code!=='CURSOR_STALE'||!cursor)throw error;this.recordCursor=undefined;return readDecisionTablePage(this.options.service!,boardId,resource,undefined,report,conversations,sort,false,false,row=>this.projectSortLabel(row),this.decisionFilters);}
        }
        try {return await this.options.service!.records(boardId, {kind, includeArchived, limit:50,...(resource?{resource}:{}), ...(cursor ? {cursor} : {})});}
        catch (error) {
            if ((error as {code?: string})?.code !== 'CURSOR_STALE' || !cursor) throw error;
            if (boardId === this.boardId && kind === this.recordKind && cursor === this.recordCursor) this.recordCursor = undefined;
            return this.options.service!.records(boardId, {kind, includeArchived, limit:50,...(resource?{resource}:{})});
        }
    }
    private preparedDecisionConsumed=false;
    private consumePreparedDecision(query:import('@nestos/kanban/contracts').KanbanDecisionQuery):import('@nestos/kanban/contracts').KanbanDecisionSnapshot|undefined {
        const seed=this.options.initialDecision;if(this.preparedDecisionConsumed||!seed)return;
        this.preparedDecisionConsumed=true;
        if(seed.boardId!==this.boardId||decisionQueryKey(seed.query)!==decisionQueryKey(query))return;
        if(seed.code)throw Object.assign(new Error('Initial decision read failed'),{code:seed.code});
        return seed.value;
    }
    private async readDecisionSnapshot(includeCatalog:boolean):Promise<import('@nestos/kanban/contracts').KanbanDecisionSnapshot & {page:import('@nestos/kanban/contracts').KanbanDecisionPage}> {
        const started=Date.now(),operationId=randomUUID(),generation=this.generation;
        const query:import('@nestos/kanban/contracts').KanbanDecisionQuery={resource:this.decisionFilters.resources===undefined?this.recordResource:undefined,cursor:this.recordCursor,sort:this.recordDecisionSort,
            ...this.decisionFilters,sections:includeCatalog?['page','catalog','projects']:['page'],locale:this.options.editor.ownerDocument.defaultView?.navigator.language};
        const read=()=>this.consumePreparedDecision(query)??this.options.service!.decisionSnapshot!(this.boardId,query);
        try {
            let snapshot;
            try {snapshot=await read();}catch(error){if((error as {code?:string}).code!=='CURSOR_STALE'||!this.recordCursor)throw error;this.recordCursor=undefined;query.cursor=undefined;snapshot=await read();}
            if(!snapshot.page)throw Object.assign(new Error('Decision page missing'),{code:'DECISION_PAGE_MISSING'});
            if(this.alive(generation)) {
                if(snapshot.resources!==undefined||snapshot.resourceCode)this.resources.accept(snapshot.resources,snapshot.resourceCode);
                if(snapshot.boards)this.options.catalogPrepared?.(snapshot.boards);
            }
            this.presentation.log?.({operationId,stage:'ui.decision.snapshot',result:'success',count:snapshot.page.decisionRows.length,durationMs:Date.now()-started});
            return {...snapshot,page:snapshot.page};
        }catch(error){this.reportRead('ui.decision.snapshot',error,operationId,started);throw error;}
    }
    private projectSortLabel(row:DecisionTableRow):string {
        if(row.kind==='conversation'&&row.value.unavailable?.kind==='project')return this.ui.label('decisionTable.projectRemoved');
        return resourceSortText(this.presentation,decisionProjectReferences(row),this.resourceCatalog)||this.ui.label('decisionTable.unassignedProjects');
    }
    private async filterDecisionResources(value:string):Promise<void> {
        if(this.dirty)throw new Error(this.ui.label('unsaved'));
        this.operationStage='ui.decision.filter';
        const resource=value?JSON.parse(value) as import('@nestos/kanban/contracts').KanbanExternalReference:undefined;
        const path=decisionListPath(this.boardId,resource),started=Date.now(),operationId=randomUUID();
        if(this.options.navigate)await this.options.navigate(path);
        else {
            const previous=this.recordResource;this.recordResource=resource;this.recordCursor=undefined;
            try{await this.refresh();}catch(error){this.recordResource=previous;const select=this.content().querySelector<HTMLSelectElement>('[data-record-resource]');if(select)select.value=previous?JSON.stringify(previous):'';throw error;}
        }
        this.presentation.log?.({operationId,stage:'ui.decision.filter',result:'success',durationMs:Date.now()-started});
    }
    private async applyDecisionFilter(target:HTMLElement):Promise<void> {
        const details=target.closest<HTMLElement>('.kanban__filter-checklist');
        if(target.dataset.action==='decision-filter-toggle-all'){
            if(details)syncFilterSelection(this.presentation,details,true);
            return;
        }
        let action=target.dataset.action;
        if(action==='decision-filter-status-group'){
            if(!details||!selectDecisionStatusGroup(details,target.dataset.statusGroup))return;
            action='decision-filter-states';
        }
        const next={...(this.loopCatalog?this.loopFilters:this.decisionFilters)};
        const values=[...target.closest('details')?.querySelectorAll<HTMLInputElement>('input:checked')??[]].map(input=>input.value);
        switch(action) {
            case 'decision-filter-states':
                next.includeArchived=values.includes('include-archived');
                next.states=values.filter(value=>value!=='include-archived') as DecisionFilterState[];
                if(!next.states.length||next.states.length===details?.querySelectorAll('input:not([value=include-archived])').length)delete next.states;
                break;
            case 'decision-filter-projects': {
                const all=details?.querySelectorAll('input[type=checkbox]').length;
                if(!this.recordResource&&(!values.length||values.length===all))delete next.resources;
                else if(!values.length||values.length===all)next.resources=[];
                else next.resources=values.map(value=>JSON.parse(value) as KanbanExternalReference);
                break;
            }
        }
        if(this.loopCatalog){
            this.loopFilters=next;
            this.loopCatalogOffset=0;
            this.renderLoopCatalog();
        }else{
            try{await this.updateDecisionFilters(next,target.dataset.statusGroup==='ended');}
            catch(error){this.paintRecords();throw error;}
        }
        const current=this.content().querySelector<HTMLElement>(`[data-action="${action}"]`);
        (current?.closest('details')?.querySelector('summary')??current)?.focus();
    }
    private async updateDecisionFilters(next:KanbanDecisionFilters,resetEndedSort=false):Promise<void> {
        if(this.dirty)throw new Error(this.ui.label('unsaved'));
        this.operationStage='ui.decision.filter';
        const started=Date.now(),operationId=randomUUID(),previous=this.decisionFilters,cursor=this.recordCursor;
        const endedSort=this.endedDecisionSort;
        if(resetEndedSort||endedDecisionFilter(previous.states)!==endedDecisionFilter(next.states))this.endedDecisionSort=undefined;
        this.decisionFilters=next;this.recordCursor=undefined;
        try{await this.showRecords(this.generation);}
        catch(error){this.decisionFilters=previous;this.endedDecisionSort=endedSort;this.recordCursor=cursor;this.reportRead('ui.decision.filter',error,operationId,started);throw error;}
        this.presentation.log?.({operationId,stage:'ui.decision.filter',result:'success',durationMs:Date.now()-started});
    }
    private decisionBadgeScope():string {return JSON.stringify([this.boardId,this.recordResource??null]);}
    private updateDecisionBadge(count:number):void {
        this.decisionBadge={scope:this.decisionBadgeScope(),count,revision:this.board?.revision};
        if(this.board)this.board.attention={board:0,log:0,...this.board.attention,decision:count};
        const badge=this.content().querySelector<HTMLElement>('[data-context-count="decision"]');
        if(badge){badge.textContent=String(count);badge.hidden=count===0;}
    }
    private async refreshDecisionBadge(generation:number,conversations?:import('@nestos/kanban/contracts').KanbanRecordConversation[],force=false):Promise<void> {
        const service=this.options.service;if(!service?.records||!service.recordConversations||!this.boardId)return;
        const started=Date.now(),scope=this.decisionBadgeScope();
        if(!force&&this.decisionBadge?.scope===scope&&this.decisionBadge.revision===this.board?.revision)return;
        try {
            const page=await readDecisionTablePage(service,this.boardId,this.recordResource,undefined,error=>this.reportRead('ui.decision.attention',error,randomUUID(),started),conversations);
            if(!page.conversationCode&&this.alive(generation)&&scope===this.decisionBadgeScope())this.updateDecisionBadge(page.attentionTotal??0);
        }catch(error){this.reportRead('ui.decision.attention',error,randomUUID(),started);}
    }
    private async sortDecisions(value:string):Promise<void> {
        if(this.dirty)throw new Error(this.ui.label('unsaved'));
        this.operationStage='ui.decision.sort';
        const previous=this.decisionSort,endedSort=this.endedDecisionSort,cursor=this.recordCursor;
        const ended=endedDecisionFilter(this.decisionFilters.states),sort=decisionSort(value);
        if(ended)this.endedDecisionSort=sort;
        else this.decisionSort=sort;
        this.recordCursor=undefined;
        try{await this.showRecords(this.generation);}
        catch(error){this.decisionSort=previous;this.endedDecisionSort=endedSort;this.recordCursor=cursor;throw error;}
    }
    private async showRecords(generation: number, loaded?: import('@nestos/kanban/contracts').KanbanRecordPage): Promise<void> {
        if (!this.recordKind || !this.options.service) return;
        const page = loaded ?? await this.readRecords();
        if (!this.alive(generation)) return;
        const signature=(page as import('./decision-table-data').DecisionTablePage).conversationSignature;
        if(signature!==undefined)this.conversationSnapshot={boardId:this.boardId,signature};
        const attention=(page as import('./decision-table-data').DecisionTablePage).attentionTotal;
        if(this.decisionFilters.resources===undefined&&!this.decisionFilters.search&&!this.decisionFilters.states?.length&&attention!==undefined&&(!(page as import('./decision-table-data').DecisionTablePage).conversationCode||this.decisionBadge?.scope!==this.decisionBadgeScope()))this.updateDecisionBadge(attention);
        this.recordPage=page;this.paintRecords();

    }
    private paintRecords():void {
        if(!this.recordPage||!this.recordKind||!this.options.service)return;
        const scope=JSON.stringify([this.boardId,this.recordResource,this.decisionFilters]);
        if(this.decisionSelectionScope&&this.decisionSelectionScope!==scope){this.decisionSelection.clear();this.decisionDraftSelection.clear();}this.decisionSelectionScope=scope;
        const page=this.recordPage as import('./decision-table-data').DecisionTablePage;
        page.archiveView={archived:false,available:!!this.options.service.archiveRecords,selected:[...this.decisionSelection.items.keys()],results:this.decisionSelection.results,drafts:{available:!!this.options.service.removeRecordConversations,selected:[...this.decisionDraftSelection.items.keys()],results:this.decisionDraftSelection.results}};
        this.content().innerHTML=this.ui.recordsView(page,this.recordKind,!!this.recordCursor,this.board,!!this.options.service.boardWorkResources,this.options.service.recordResources?{resources:this.resourceCatalog}:undefined,this.recordDecisionSort,
            {...this.decisionFilters,resources:this.decisionFilters.resources??(this.recordResource?[this.recordResource]:undefined)},!!this.options.service.batchVerification);
    }
    private async removeSelectedDecisionDrafts():Promise<void>{
        const service=this.options.service!,selection=this.decisionDraftSelection;
        if(!service.removeRecordConversations||!selection.items.size)return;
        if(!await showConfirmDialog(this.ui.label('decisionDraft.removeHelp'),{title:this.ui.label('decisionDraft.remove'),confirmText:this.ui.label('decisionDraft.remove'),cancelText:this.ui.label('cancel')}))return;
        this.operationStage='ui.decision.draft.remove';
        await selection.remove(service,this.boardId,(error,id,started)=>this.reportRead('ui.decision.draft.remove',error,id,started));
        this.options.committed?.();await this.refresh();
    }
    private async archiveSelectedDecisions():Promise<void>{
        const service=this.options.service!,selection=this.decisionSelection;
        if(!service.archiveRecords||!selection.items.size)return;
        this.operationStage='ui.decision.archive';selection.operationId??=randomUUID();
        const result=await service.archiveRecords(this.boardId,selection.prepare(selection.operationId));
        selection.apply(result);this.options.committed?.();await this.refresh();
    }
    private async loadDecisionSessions():Promise<void> {
        const id=this.recordId,service=this.options.service;
        const section=this.panel().querySelector<HTMLElement>('[data-record-sessions]');
        if(!id||!service?.recordSessions||!section||section.dataset.loading||section.dataset.loaded)return;
        section.dataset.loading='true';
        try {await this.supplement('ui.record.planning-sessions',this.generation,()=>service.recordSessions!(this.boardId,id),sessions=>{
            if(this.recordId!==id)return;
            this.setSection('[data-record-sessions]',planningSessionsView(this.presentation,sessions,this.options.sessionUrl));
            section.dataset.loaded='true';
        },'[data-record-sessions]');} finally {delete section.dataset.loading;}
    }
    private async showRecord(id: string, generation = this.generation,conversations?:import('@nestos/kanban/contracts').KanbanRecordConversation[]): Promise<void> {
        if (!this.options.service) return;
        const record = await this.options.service.record(this.boardId, id);
        const key=JSON.stringify([this.boardId,id]);if(this.recurrenceHistoryKey!==key){this.recurrenceHistoryKey=key;this.recurrenceHistoryCursor=undefined;this.recurrenceHistoryPrevious=[];}
        const paged=!!(record.recurrence||record.hadRecurrence)&&!!this.options.service.recordExecutionPage;
        const [result,,modules]=await Promise.all([record.kind==='decision'?(paged?this.options.service.recordExecutionPage!(this.boardId,id,{limit:20,cursor:this.recurrenceHistoryCursor,includeManagementTasks:true}):this.options.service.recordExecutions?.(this.boardId,id,{includeManagementTasks:true})):undefined,
            record.kind==='decision'&&!this.resourceCatalog&&!this.resourceCatalogError?this.readRecordResources():undefined,
            record.externalRefs?.some(ref=>ref.system==='nestos-decision-module')?this.options.service.decisionModules?.().catch(()=>undefined):undefined]);
        if (!this.alive(generation)) return;
        const page=paged?result as import('@nestos/kanban/contracts').KanbanRecordExecutionPage|undefined:undefined;
        const executions=page?[...page.active,...page.items.filter(row=>!page.active.some(active=>active.id===row.id))]:result as import('@nestos/kanban/contracts').KanbanRecordExecution[]|undefined;this.recurrenceHistoryNext=page?.nextCursor;
        this.recordDetailKind=record.kind;
        for(const button of this.content().querySelectorAll<HTMLButtonElement>('[data-action=new-item]')){
            button.dataset.action=record.kind==='decision'?'new-decision':'new-log';button.textContent=this.ui.label(record.kind==='decision'?'newDecision':'newLog');
        }
        this.attentionRevision??=this.board?.revision;
        this.recordId=id;this.recordRevision=record.revision; this.drawer.show(this.ui.recordDetail(record, this.board!, executions, !!this.options.service.controlRecord, this.resourceCatalog,this.options.sessionUrl,modules,paged?{previous:this.recurrenceHistoryPrevious.length>0,next:!!this.recurrenceHistoryNext,activeIds:page?.active.map(row=>row.id)??[]}:undefined,!!this.options.service.fixTask), 'record:' + id);
        if(record.kind==='decision'){const rows=conversations??await this.readDecisionReports(generation);if(rows&&this.alive(generation)){this.conversationSnapshot={boardId:this.boardId,signature:JSON.stringify(rows)};const report=rows.find(row=>row.recordId===id&&row.state==='blocked');this.setSection('[data-decision-reports]',report?.code?`<p role="status">${escapeHTML(record.title)} · ${escapeHTML(decisionFailure(this.presentation,report.code))}</p>`:'');}}
        await this.showReferenceLinks(record.externalRefs?.filter(ref=>ref.system!=='nestos-decision-module')??[], generation); this.options.selected(this.getActiveResourceId());
    }
    private get decisionProject():KanbanExternalReference|undefined {
        const projects=this.decisionFilters.resources;
        return projects===undefined?this.recordResource:projects.length===1?projects[0]:undefined;
    }
    private async startDecisionConversation(target:HTMLElement):Promise<void> {
        this.operationStage='ui.decision.create';
        const service=this.options.service;
        if(!service?.startRecordConversation)throw Object.assign(new Error('Decision conversation unavailable'),{code:'DECISION_SESSION_UNAVAILABLE'});
        if(target.dataset.conversationId)this.decisionOperation={boardId:this.boardId,id:target.dataset.conversationId,selectScope:target.dataset.selectScope==='true'};
        if(this.decisionOperation?.selectScope){await this.chooseDecisionResources();return;}
        if(this.decisionOperation?.boardId!==this.boardId){this.decisionOperation=undefined;await this.chooseDecisionResources();return;}
        if(this.decisionProject&&this.decisionOperation.primaryResource&&!sameResource(this.decisionOperation.primaryResource,this.decisionProject))throw Object.assign(new Error('Frozen creation belongs to another project'),{code:'DECISION_PROJECT_SELECTION_FROZEN'});
        await this.createDecisionConversation();
    }
    private async chooseDecisionResources(recurringOnly=false):Promise<void> {
        this.operationStage='ui.decision.resources';
        const boardId=this.loopCreationBoard??this.boardId,generation=this.generation;
        const form=this.panel().querySelector<HTMLFormElement>('[data-form=decision-conversation]');
        const selected=form?.querySelector('[name=primaryResource]')?new FormData(form).getAll('decisionModule').map(String):undefined;
        this.drawer.show(decisionResourcesForm(this.presentation,undefined,false,undefined,[],recurringOnly),'decision-resources');
        void this.loadDecisionResources(boardId,generation,recurringOnly,this.decisionOperation?.moduleIds??selected);
    }
    private async loadDecisionResources(boardId:string,generation:number,recurringOnly:boolean,selectedModules?:string[]):Promise<void> {
        const started=Date.now(),operationId=randomUUID();
        try {
            const [resources,modules,harnessCatalog]=await Promise.all([this.options.service?.recordResources?.(),this.options.service?.decisionModules?.(),this.options.service?.boardSettings?.(boardId)]);
            if(!this.alive(generation)||boardId!==(this.loopCreationBoard??this.boardId)||!this.drawer.open)return;
            const {harnesses,harnessModels}=decisionHarnessDraft(harnessCatalog,this.decisionOperation?.primaryResource?this.decisionOperation:undefined);
            this.drawer.show(decisionResourcesForm(this.presentation,resources??[],false,this.loopSource?{system:'nestos-remote-project',id:this.loopSource.projectId}:this.decisionProject,modules,recurringOnly,!!this.loopSource,selectedModules,harnessCatalog,harnesses,this.decisionOperation?.manualStart),'decision-resources');syncDecisionResources(this.panel());
            const models=this.options.service?.decisionHarnessModels,form=this.panel().querySelector<HTMLFormElement>('form');
            if(models&&form&&form.elements.namedItem('primaryResource'))bindDecisionHarnessModels(form,this.presentation,
                (project,profile)=>models.call(this.options.service,boardId,project,profile),harnessModels);
            this.presentation.log?.({operationId,stage:'ui.decision.resources',result:'success',count:resources?.length??0,durationMs:Date.now()-started});
        }catch(error){if(!this.alive(generation)||!this.drawer.open)return;this.drawer.show(decisionResourcesForm(this.presentation,undefined,true,undefined,[],recurringOnly),'decision-resources');this.error(errorText(error,this.ui.label,'ui.decision.resources'));const code=(error as {code?:string})?.code;this.presentation.log?.({operationId,stage:'ui.decision.resources',result:'failure',code:typeof code==='string'&&/^[A-Z_]{1,80}$/.test(code)?code:'DECISION_RESOURCES_FAILED',durationMs:Date.now()-started,...failureDetails(error)});}
    }
    private async openTaskHarnessRecovery():Promise<void> {
        const recovery=this.recovery,boardId=this.boardId,generation=this.generation;
        if(!recovery?.harnessReselection||!this.options.service?.recoverTask)return;
        const catalog=await this.options.service.boardSettings?.(boardId);
        if(catalog&&this.alive(generation)&&this.recovery===recovery)
            this.drawer.show(taskHarnessRecoveryForm(this.presentation,recovery,catalog),'task-harness-recovery');
    }
    private async submitTaskHarnessRecovery(form:HTMLFormElement,data:FormData,operationId:string):Promise<void> {
        const recovery=this.recovery,selected=recovery?.harnessReselection;
        if(!recovery||!selected)return;
        const harnessProfileId=String(data.get('harness-'+selected.role)??'');
        if(!harnessProfileId||form.querySelector<HTMLOptionElement>('[name=harness-'+selected.role+'] option:checked')?.disabled)throw Object.assign(Error('Select a Harness'),{code:'DECISION_HARNESS_SELECTION_INVALID'});
        const result=await this.options.service!.recoverTask!(this.boardId,{operationId,itemId:recovery.itemId,expectedRevision:recovery.revision,action:'reselect-harness',harnessProfileId});
        if(result.state==='blocked')throw Object.assign(Error('Harness recovery blocked'),{code:result.code});
        this.options.committed?.();await this.refresh();
    }
    private async openDecisionHarnessRecovery(boardId:string,id:string):Promise<boolean> {
        const service=this.options.service, generation=this.generation;
        const [rows,catalog]=await Promise.all([service?.recordConversations?.(boardId),service?.boardSettings?.(boardId)]);
        const row=rows?.find(entry=>entry.id===id&&entry.harnessSelectionEditable);
        if(!row||!catalog||!this.alive(generation))return false;
        this.decisionHarnessRecovery=row;
        this.drawer.show(decisionHarnessRecoveryForm(this.presentation,row,catalog),'decision-resources');
        return true;
    }
    private async submitDecisionHarnessRecovery(form:HTMLFormElement,data:FormData):Promise<void> {
        const row=this.decisionHarnessRecovery!;
        if(!data.has('harness-decision')||form.querySelector<HTMLOptionElement>('[name=harness-decision] option:checked')?.disabled)throw Object.assign(Error('Select a Harness'),{code:'DECISION_HARNESS_SELECTION_INVALID'});
        const {decision:_previous,...harnesses}=row.harnesses??{},decision=String(data.get('harness-decision'));
        const created=await this.options.service!.startRecordConversation!(row.boardId,{operationId:row.id,expectedHarnessFingerprint:row.attentionFingerprint,harnesses:{...harnesses,...(decision?{decision}:{})}}).catch(async error=>{
            try{await this.openDecisionHarnessRecovery(row.boardId,row.id);}catch{/* Preserve the original failure. */}
            throw error;
        });
        if(!created.resourceId)throw Object.assign(Error('Decision session unavailable'),{code:created.code??'DECISION_SESSION_OUTCOME_UNKNOWN'});
        this.decisionHarnessRecovery=undefined;this.decisionOperation=undefined;
        this.options.committed?.();await this.options.openSession(created.resourceId);this.closePanel();
    }
    private async createDecisionConversation():Promise<void> {
        this.operationStage='ui.decision.create';
        const operation=this.decisionOperation!;
        const created=await this.options.service!.startRecordConversation!(operation.boardId,{operationId:operation.id,...(operation.sourceSession?{sourceSession:operation.sourceSession}:{}),...(operation.manualStart?{manualStart:operation.manualStart}:{}),...(operation.recurrence!==undefined?{recurrence:operation.recurrence}:{}),...(operation.resources?{resources:operation.resources}:{}),...(operation.primaryResource?{primaryResource:operation.primaryResource}:{}),...(operation.moduleIds?{moduleIds:operation.moduleIds}:{}),...(operation.harnesses?{harnesses:operation.harnesses}:{}),...(operation.harnessModels?{harnessModels:operation.harnessModels}:{})}).catch(async error=>{
            if(operation.harnesses?.decision){
                try{await this.openDecisionHarnessRecovery(operation.boardId,operation.id);}catch{/* Preserve the original failure. */}
            }
            throw error;
        });
        if(!created.resourceId)throw Object.assign(new Error('Decision session unavailable'),{code:created.code??'DECISION_SESSION_OUTCOME_UNKNOWN'});
        if (this.loopCatalog) {this.invalid = true; this.loopCatalogOffset = 0;}
        this.options.committed?.();await this.options.openSession(created.resourceId);this.decisionOperation=undefined;
        this.dirty=false;if(!this.abort.signal.aborted)this.drawer.close();
        if(this.loopCatalog&&this.visible&&!this.abort.signal.aborted){
            try{await this.refresh();}catch(error){this.reportRead('ui.loop.refresh',error);}
        }
    }
    private async showReferenceLinks(references: import('@nestos/kanban/contracts').KanbanExternalReference[], generation: number, skip = new Set<string>()): Promise<void> {
        if (!this.options.referenceLink) return;
        const started = Date.now(), operationId=randomUUID(), resources=this.resourceCatalog;
        const results = await Promise.allSettled(references.filter(ref => !skip.has(ref.id)).map(ref => this.options.referenceLink!(ref, resources)));
        if (!this.alive(generation) || resources !== this.resourceCatalog) return;
        const resolved = results.flatMap(result => result.status === 'fulfilled' && result.value ? [result.value] : []);
        const links = [...new Map(resolved.map(link => [link.href, link])).values()];
        const slot = this.panel().querySelector('[data-reference-links]');
        if (slot) slot.innerHTML = links.map(link => linkPair(this.presentation, link.href, link.label, link.sessionId)).join('');
        const errors = results.filter((result): result is PromiseRejectedResult => result.status === 'rejected');
        if (errors.length) {
            const raw = (errors[0].reason as {code?: unknown})?.code, code = typeof raw === 'string' && /^[A-Z][A-Z0-9_]{0,79}$/.test(raw) ? raw : 'SESSION_LINK_UNAVAILABLE';
            if (slot) {const error = document.createElement('p'); error.setAttribute('role', 'alert'); error.textContent = this.ui.label('sessionLinkUnavailable') + ' (' + code + ')'; slot.append(error);}
            this.presentation.log?.({operationId, stage: 'ui.reference-links', result: 'failure', code, ...failureDetails(errors[0].reason), durationMs: Date.now() - started});
        } else this.presentation.log?.({operationId,stage:'ui.reference-links',result:'success',count:links.length,durationMs:Date.now()-started});
    }
    private async loadWorkResources(inspect = false, refresh = false,snapshot?:KanbanTaskSnapshot): Promise<void> {
        const service = this.options.service, boardId = this.boardId, itemId = this.item?.id;
        const section = this.panel().querySelector<HTMLDetailsElement>('[data-work-resources]');
        if (!service?.workResources || !itemId || !section || section.dataset.loading || !refresh && section.dataset.loaded) return;
        const operationId = randomUUID(), started = Date.now(), revision = section.dataset.associationRevision;
        const controls = section.querySelectorAll<HTMLButtonElement>('[data-action="inspect-work-resources"]:enabled, [data-action="refresh-work-resources"]:enabled');
        section.dataset.loading = 'true';
        for (const control of controls) control.disabled = true;
        if (!section.dataset.loaded) this.setSection('[data-work-resource-body]', `<p role="status">${escapeHTML(this.ui.label('loading'))}</p>`);
        try {
            let resources = await (snapshot?readTaskSection(snapshot.workResources):service.workResources(boardId, itemId, {inspect}));
            if (this.abort.signal.aborted || !section.isConnected || this.item?.id !== itemId || this.boardId !== boardId || revision !== section.dataset.associationRevision) return;
            if(snapshot&&this.workResourceSnapshot?.itemId===itemId){
                const previous=new Map(this.workResourceSnapshot.rows.map(row=>[row.id,row]));
                resources=resources.map(row=>row.state==='associated'&&!row.resolution?previous.get(row.id)??row:row);
            }
            this.workResourceSnapshot={itemId,rows:resources};
            this.setSection('[data-work-resource-body]', workResourcesView(this.presentation, resources,itemId,section.hasAttribute('data-resource-table'))); section.dataset.loaded = 'true';
            this.setSection('[data-finalization-status]',finalizationStatus(this.presentation,this.operations,this.workResourceSnapshot?.rows));
        } catch (error) {
            if (!section.isConnected || this.abort.signal.aborted) return;
            this.reportRead('ui.item.work-resources', error, operationId, started);
            const body = section.querySelector('[data-work-resource-body]'), notice = document.createElement('p');
            notice.setAttribute('role', 'alert'); notice.textContent = errorText(error, this.ui.label, 'ui.item.work-resources'); body?.append(notice);
        } finally {
            delete section.dataset.loading;
            for (const control of controls) control.disabled = false;
            if (!this.abort.signal.aborted && section.isConnected && (section.open||section.hasAttribute('data-resource-table')) && revision !== section.dataset.associationRevision) void this.loadWorkResources(false, true);
        }
    }
    private async loadRelatedSessions(refresh = false): Promise<void> {
        const service = this.options.service, boardId = this.boardId, itemId = this.item?.id;
        const details = this.panel().querySelector<HTMLDetailsElement>('[data-related-sessions]');
        if (!service?.executionSession || !itemId || !details || details.dataset.loading || !refresh && details.dataset.loaded) return;
        details.dataset.loading = 'true';
        this.setSection('[data-related-sessions-body]', `<p role="status">${escapeHTML(this.ui.label('loading'))}</p>`);
        try {
            await this.supplement('ui.item.related-sessions', this.generation, () => service.executionSession!(boardId, itemId, {includeRelated: true}), detail => {
                if (this.item?.id !== itemId || this.boardId !== boardId) return;
                this.setSection('[data-related-sessions-body]', relatedSessionsView(this.presentation, detail, this.options.sessionUrl));
                details.dataset.loaded = 'true';
            }, '[data-related-sessions-body]');
        } finally {delete details.dataset.loading;}
    }
    private async click(event: Event): Promise<void> {
        const target = (event.target as HTMLElement).closest<HTMLElement>('[data-context-help], button, a'); if (!target || target.matches(':disabled')) return;
        if (this.unavailable) {
            if (target.dataset.action === 'unavailable-return') {
                if (this.options.navigate) await this.options.navigate('/');
                else {if (this.dirty) throw new Error(this.ui.label('unsaved')); this.unavailable = false; await this.openResource('/');}
                return;
            }
            if (target.dataset.action === 'close-panel') {await this.requestClose(true); return;}
            if (!['copy-reference','copy-link','copy-resource'].includes(target.dataset.action ?? '')) throw new Error(this.ui.label('resourceUnavailable'));
        }
        if (target.dataset.action === 'refresh-related-sessions') {await this.loadRelatedSessions(true); return;}
        for (const menu of this.options.editor.querySelectorAll<HTMLDetailsElement>('[data-popover][open]')) if (!menu.contains(target)) menu.open = false;
        if (target.dataset.session) {event.preventDefault();const stale=target.closest<HTMLElement>('[data-reference-unavailable=true]');if(stale&&this.options.service?.controlRecordConversation){await this.controlConversation(stale,'cleanup-reference');return;}await this.options.openSession(target.dataset.session); return;}
        if (this.dirty && !['close-panel', 'copy-reference', 'copy-link', 'copy-resource','operation-skip-open','operation-cancel-open','operation-panel-close','open-task-discussion'].includes(target.dataset.action ?? '')) throw new Error(this.ui.label('unsaved'));
        if(['operation-skip-open','operation-cancel-open','operation-panel-close'].includes(target.dataset.action??'')){
            const row=target.closest('[data-operation-id]');
            for(const panel of row?.querySelectorAll<HTMLElement>('[data-operation-skip-panel],[data-operation-cancel-panel]')??[])panel.hidden=target.dataset.action==='operation-panel-close'||(target.dataset.action==='operation-skip-open'?!panel.hasAttribute('data-operation-skip-panel'):!panel.hasAttribute('data-operation-cancel-panel'));
            return;
        }
        if(target.dataset.action==='edit-decision-delivery'){
            const element=this.panel().querySelector<HTMLElement>('[data-decision-delivery-editor]');if(!element)return;
            this.deliveryEditor??=new DecisionDeliveryEditor(this.options.service!,this.presentation,value=>{this.dirty=value;},async()=>{this.options.committed?.();await this.refresh();},(error,id,started)=>this.reportRead('ui.record.delivery',error,id,started));
            const binding=this.recordId?{boardId:this.boardId,recordId:this.recordId,revision:this.recordRevision!,mode:target.dataset.deliveryMode as import('@nestos/kanban/contracts').KanbanVerificationMode,editable:true}:undefined;
            await this.deliveryEditor.open(element,this.boardId,this.itemId,binding);return;
        }
        if(['recurrence-edit','recurrence-pause','recurrence-resume','recurrence-stop','recurrence-rebuild'].includes(target.dataset.action??'')&&(this.recordId||this.loopDecision?.record)&&this.options.service){
            this.recurrenceEditor??=new DecisionRecurrenceEditor(this.options.service,this.presentation,value=>{this.dirty=value;},async()=>{this.options.committed?.();await this.refresh();},(error,id,started)=>this.reportRead('ui.record.recurrence.save',error,id,started),(error,id,started)=>this.reportRead('ui.record.recurrence.refresh',error,id,started));
            const record=this.loopDecision?.record??await this.options.service.record(this.boardId,this.recordId);
            if(target.dataset.action==='recurrence-rebuild'){
                if(await showConfirmDialog(this.ui.label('recurrence.rebuildConfirm'),{title:this.ui.label('recurrence.rebuild'),confirmText:this.ui.label('recurrence.rebuild'),cancelText:this.ui.label('cancel')}))
                    await this.recurrenceEditor.rebuild(this.boardId,record);
                return;
            }
            if(target.dataset.action==='recurrence-edit'){const element=target.closest('[data-recurrence]')?.querySelector<HTMLElement>('[data-recurrence-editor]');if(element)this.recurrenceEditor.open(element,record,this.boardId);}
            else await this.recurrenceEditor.control(this.boardId,record,target.dataset.action==='recurrence-pause'?'paused':target.dataset.action==='recurrence-stop'?'stopped':'active');
            return;
        }
        if((target.dataset.action==='recurrence-next'||target.dataset.action==='recurrence-previous')&&this.recordId){
            const oldCursor=this.recurrenceHistoryCursor,oldPrevious=[...this.recurrenceHistoryPrevious];
            if(target.dataset.action==='recurrence-next'&&this.recurrenceHistoryNext){this.recurrenceHistoryPrevious.push(oldCursor);this.recurrenceHistoryCursor=this.recurrenceHistoryNext;}
            else if(target.dataset.action==='recurrence-previous'&&this.recurrenceHistoryPrevious.length)this.recurrenceHistoryCursor=this.recurrenceHistoryPrevious.pop();else return;
            try{await this.showRecord(this.recordId);}catch(error){this.recurrenceHistoryCursor=oldCursor;this.recurrenceHistoryPrevious=oldPrevious;throw error;}return;
        }
        if(target.dataset.action==='recurrence-receipts'){
            const service=this.options.service,board=target.dataset.progressBoard,item=target.dataset.progressItem,section=target.closest('[data-recurrence-run]')?.querySelector<HTMLElement>('[data-recurrence-receipts]');
            if(!service?.itemOperations||!board||!item||!section)throw Object.assign(Error('Operation receipts unavailable'),{code:'OPERATION_UNAVAILABLE'});
            const started=Date.now(),operationId=randomUUID();section.textContent=this.ui.label('loading');
            try{const view=await service.itemOperations(board,item);if(section.isConnected)section.innerHTML=recurrenceReceipts(this.presentation,view);}
            catch(error){this.reportRead('ui.record.recurrence.receipts',error,operationId,started);const code=(error as {code?:string})?.code??'OPERATION_UNAVAILABLE';if(section.isConnected)section.textContent=decisionFailure(this.presentation,code);}
            return;
        }
        if(this.loopCatalog&&['loop-recurrence-pause','loop-recurrence-resume'].includes(target.dataset.action??'')){
            await this.controlLoopRecurrence(target);return;
        }
        if(!this.loopCatalog&&target.dataset.action==='decision-sort-column'){await this.sortDecisions(target.dataset.sort!);return;}
        if(['dismiss-conversation-attention','cleanup-conversation-reference'].includes(target.dataset.action??'')){await this.controlConversation(target,target.dataset.action==='cleanup-conversation-reference'?'cleanup-reference':'dismiss-attention');return;}
        if(target.dataset.action==='dismiss-decision-attention'&&this.options.service?.controlRecord){
            const fingerprint=target.dataset.attentionFingerprint!,recordId=target.dataset.attentionRecord!,key=JSON.stringify([this.boardId,recordId,'dismiss-attention',fingerprint]);
            if(!this.cleanupRequests.has(key))this.cleanupRequests.set(key,randomUUID());
            await this.options.service.controlRecord(this.boardId,{recordId,operationId:this.cleanupRequests.get(key)!,action:'dismiss-attention',attentionFingerprint:fingerprint});await this.refresh();return;
        }
        if(target.dataset.action==='reselect-decision-harness'){
            const boardId=target.closest<HTMLElement>('[data-decision-board]')?.dataset.decisionBoard??this.boardId;
            await this.openDecisionHarnessRecovery(boardId,target.dataset.conversationId!);return;
        }
        if (this.loopCatalog && await this.clickLoopCatalog(target)) return;
        if (this.loopId) {
            const action = target.dataset.action ?? '';
            if (action === 'loop-task-detail') {await this.loadLoopTask(target); return;}
            if (action === 'loop-more-children') {await this.moreLoopChildren(target); return;}
            if (['loop-next','loop-previous','loop-tab-decision','loop-tab-board'].includes(action)) {await this.changeLoopPage(action); return;}
        }
        if(target.dataset.action==='decision-resources-retry'){await this.chooseDecisionResources(target.dataset.recurringOnly==='true');return;}
        const path = this.navigationTarget(target);
        if (path && this.options.navigate) {await this.options.navigate(path); return;}
        if (target.dataset.board) {if(!this.boardId&&this.recordResource){this.boardId=target.dataset.board;this.recordKind='decision';this.recordCursor=undefined;await this.refresh();}else await this.navigate(target.dataset.board,path?.endsWith('/@decision')?'decision':undefined);return;}
        if(target.dataset.action?.startsWith('decision-filter-')){await this.applyDecisionFilter(target);return;}
        if (target.dataset.context) {this.worktreeView=target.dataset.context==='worktrees';this.worktreeCursor=undefined;this.recordKind = ['board','worktrees'].includes(target.dataset.context)?undefined:target.dataset.context as 'log'|'decision'; this.recordCursor = undefined; this.closePanel(); await this.refresh(true); return;}
        if (target.dataset.record && this.loopId) {
            this.loopId = ''; this.loopDecision = undefined; this.recordId = target.dataset.record;
            await this.refresh(true); return;
        }
        if (target.dataset.record) {this.worktreeView=false;this.itemId = ''; this.item = undefined; await this.showRecord(target.dataset.record); return;}
        if (target.dataset.item) {this.worktreeView=false;this.recordId = ''; this.itemId = target.dataset.item; if(this.options.service?.taskSnapshot)await this.refresh();else await this.showItem(); return;}
        const action = target.dataset.action;
        if(action==='view-item-decision'&&this.item){
            this.operationStage='ui.item.decision';
            const service=this.options.service!;
            const binding=this.board&&isKanbanRecurringRunBoard(this.board)?await service.recordDelivery?.(this.boardId,this.item.id):undefined;
            const boardId=binding?.boardId??this.boardId;
            const recordId=binding?.recordId??(await service.records(boardId,{kind:'decision',itemId:this.item.id,limit:1})).items[0]?.id;
            if(!recordId)throw Object.assign(Error('Decision record unavailable'),{code:'RECORD_NOT_FOUND'});
            const path=`/board/${encodeURIComponent(boardId)}/${binding?'@loop':'@record'}/${encodeURIComponent(recordId)}`;
            if(this.options.navigate)await this.options.navigate(path);
            else await this.openResource(path);
            return;
        }
        if (action === 'retry-read-section') {
            if (this.recordId && target.dataset.readStage === 'ui.record.planning-sessions') await this.loadDecisionSessions();
            else if (this.recordId) await this.showRecord(this.recordId);
            else if (target.dataset.readStage === 'ui.item.operations') await this.loadOperations(this.generation);
            else if (target.dataset.readStage === 'ui.item.related-sessions') await this.loadRelatedSessions(true);
            else if (this.item && ['ui.item.coordination','ui.item.session','ui.item.recovery'].includes(target.dataset.readStage ?? '')) await this.loadExecutionSections(this.generation, this.item, this.itemArchived,this.itemTaskPhase);
            else await this.refresh();
            return;
        }
        if(action==='remove-selected-decision-drafts'){await this.removeSelectedDecisionDrafts();return;}
        if(action==='archive-selected-decisions'){await this.archiveSelectedDecisions();return;}
        if(action==='open-session-interaction'){
            this.operationStage='ui.session.interaction';
            const resource=target.dataset.interactionResource!;
            if(this.options.openSessionInteraction)await this.options.openSessionInteraction(resource,this.abort.signal);
            else await this.options.openSession(resource);
            if(!this.abort.signal.aborted)await this.refresh();return;
        }
        if(action==='open-task-session'||action==='open-decision-task-session'||action==='open-decision-task'){
            this.operationStage=action==='open-task-session'?'ui.task.session':'ui.decision.task-session';
            const board=target.dataset.progressBoard||this.boardId,itemId=target.dataset.progressItem!,service=this.options.service!;
            if(action==='open-decision-task'){
                const path=`/board/${encodeURIComponent(board)}/${encodeURIComponent(itemId)}`;
                if (this.options.navigate) await this.options.navigate(path);
                else if (this.loopCatalog || this.loopId) await this.loadResource(path);
                else {this.boardId=board;this.itemId=itemId;this.recordKind=undefined;await this.refresh();}
                return;
            }
            if(target.dataset.sessionResource){await this.options.openSession(target.dataset.sessionResource);return;}
            const kind=target.dataset.participationKind;
            const management=kind==='management'||kind!=='execution'&&kanbanTaskType((await service.item(board,itemId)).item)==='coordination';
            const session=management?await service.planningSession?.(board,itemId):(await service.executionSession?.(board,itemId))?.current;
            const resource=session?.resourceId??session?.sessionId;
            if(!resource&&action==='open-task-session'){this.itemId=itemId;await this.showItem();return;}
            if(!resource)throw Object.assign(new Error('Task Session unavailable'),{code:'DECISION_TASK_SESSION_UNAVAILABLE'});
            await this.options.openSession(resource);return;
        }
        if(action==='open-task-discussion'&&this.item&&this.board&&isKanbanHumanChecklistTask(this.board,this.item)){
            this.operationStage='ui.task.discussion';
            const item=this.item,path=this.getActiveResourceId();
            const link=this.presentation.referenceUrl?.(path)??path;
            const note=target.closest('form')?.querySelector<HTMLTextAreaElement>('[name=note]')?.value;
            const context=this.ui.label('manualTask.discussionPrompt',{reference:kanbanReference(this.board,item),title:item.title,acceptance:item.acceptance,link});
            await this.options.openTaskDiscussion?.(this.board.id,item,note?.trim()?context+'\n\n'+note.trim():context);
            if(!this.abort.signal.aborted&&!item.participants.some(p=>p.roles.includes('discussion'))){
                const started=Date.now(),operationId=randomUUID();
                try {
                    await this.refresh();
                    const input=this.panel().querySelector<HTMLTextAreaElement>('[data-form="manual-task"] [name="note"]');
                    if(input&&note!==undefined)input.value=note;
                } catch(error) {this.reportRead('ui.task.discussion.refresh',error,operationId,started);}
            }
            return;
        }
        if(action==='open-task-communication'){this.operationStage='ui.task.communication';target.dataset.operationId??=randomUUID();const conversation=await this.options.service?.openTaskCommunication?.(this.boardId,{itemId:target.dataset.communicationItem!,operationId:target.dataset.operationId});if(!conversation?.resourceId)throw Object.assign(new Error('Session unavailable'),{code:'COORDINATION_SESSION_UNAVAILABLE'});await this.options.openSession?.(conversation.resourceId);return;}
        if(action==='open-record-coordination'||action==='open-task-coordination'){
            this.operationStage='ui.coordination.open';
            const service=this.options.service!;target.dataset.operationId??=randomUUID();
            const conversation=action==='open-record-coordination'?await service.openRecordCoordination?.(this.boardId,{recordId:target.dataset.coordinationRecord!,operationId:target.dataset.operationId}):this.item?await service.openTaskCoordination?.(this.boardId,{itemId:this.item.id,operationId:target.dataset.operationId}):undefined;
            if(!conversation?.resourceId)throw Object.assign(new Error('Coordination conversation unavailable'),{code:'COORDINATION_SESSION_UNAVAILABLE'});
            await this.options.openSession?.(conversation.resourceId);return;
        }
        if(action==='reselect-task-harness'){await this.openTaskHarnessRecovery();return;}
        if (action === 'retry-analysis' || action === 'reanalyze') {await this.retryPlanning();return;}
        if (action === 'refresh-planning-retry') {await this.refresh();return;}
        if(action==='comments-earlier'&&this.item){
            const item=this.item,key=this.boardId+'/'+item.id+'/'+item.revision,rows=await this.readItemEvents(item),before=rows[0]?.sequence??1;
            if(before<=1)return;
            const older=await this.options.service!.events(this.boardId,Math.max(0,before-201),Math.min(200,before-1));
            if(this.eventRead?.key===key)this.eventRead.promise=Promise.resolve([...older,...rows]);
            this.loadComments(this.generation,item);return;
        }
        if(action==='open-task-group'&&this.item?.planning?.parentId){
            const id=this.item.planning.parentId,path=`/board/${encodeURIComponent(this.boardId)}/${encodeURIComponent(id)}`;
            if(this.options.navigate)await this.options.navigate(path);else{this.itemId=id;await this.showItem();}return;
        }
        if(action==='toggle-detail-text'){
            const region=target.closest<HTMLElement>('[data-detail-text]');if(!region)return;
            const expanded=target.getAttribute('aria-expanded')!=='true';region.dataset.expanded=String(expanded);target.setAttribute('aria-expanded',String(expanded));
            target.setAttribute('aria-label',this.ui.label(expanded?'collapseText':'expandText'));target.textContent=expanded?this.ui.label('collapseText'):'…';return;
        }
        if (action === 'continue-execution' && this.item && target.dataset.dispatch) {
            await this.execute({type: 'continue-execution', previousDispatchId: target.dataset.dispatch, dispatchId: randomUUID()}); return;
        }
        if (action === 'refresh-work-resources' || action === 'inspect-work-resources') {
            const section = this.panel().querySelector<HTMLDetailsElement>('[data-work-resources]');
            await this.loadWorkResources(action === 'inspect-work-resources', true);
            if (target.hasAttribute('data-reveal-resources') && section?.isConnected) {
                if (section instanceof HTMLDetailsElement) section.open = true;
                section.scrollIntoView({block:'nearest'});
            }
            return;
        }
        if(action==='inspect-board-work-resource'){await this.inspectBoardResource(target);return;}
        if(action==='toggle-cleaned-worktrees'){this.includeCleanedWorktrees=!this.includeCleanedWorktrees;this.worktreeCursor=undefined;await this.showWorktrees();return;}
        if(action==='worktrees-next'||action==='worktrees-first'){this.worktreeCursor=action==='worktrees-next'?target.dataset.cursor:undefined;await this.showWorktrees();return;}
        if(action==='ignore-work-resource'&&this.options.service?.cleanupWorkResource){
            const itemId=target.dataset.ownerItem||this.item?.id;if(!itemId)return;
            const key=JSON.stringify([this.boardId,itemId,target.dataset.resource,'ignore']);
            if(!this.cleanupRequests.has(key))this.cleanupRequests.set(key,randomUUID());
            await this.options.service.cleanupWorkResource(this.boardId,{operationId:this.cleanupRequests.get(key)!,itemId,resourceId:target.dataset.resource!,version:target.dataset.version??'',resolution:'ignore',reason:this.ui.label('workResourceIgnoreReason')});
            if(this.worktreeView)await this.showWorktrees();else {await this.loadWorkResources(true,true);await this.loadOperations(this.generation);}return;
        }
        if(action==='cleanup-work-resource'&&this.options.service?.cleanupWorkResource){
            const itemId=target.dataset.ownerItem??this.item?.id;if(!itemId)return;
            if(!await showConfirmDialog(this.ui.label('cleanupWorkResourceConfirm'),{title:this.ui.label('cleanupWorkResource'),confirmText:this.ui.label('cleanupWorkResource'),cancelText:this.ui.label('cancel')}))return;
            const key=JSON.stringify([this.boardId,target.dataset.resource,target.dataset.version]);
            if(!this.cleanupRequests.has(key))this.cleanupRequests.set(key,randomUUID());
            try{await this.options.service.cleanupWorkResource(this.boardId,{operationId:this.cleanupRequests.get(key)!,itemId,resourceId:target.dataset.resource!,version:target.dataset.version!});}
            finally{if(this.worktreeView)await this.showWorktrees();else {await this.loadWorkResources(!!this.panel().querySelector('[data-resource-table]'),true);await this.loadOperations(this.generation);}}return;
        }
        if (action === 'close-panel' || action === 'dismiss-panel') {await this.requestClose(action === 'close-panel'); return;}
        if (action === 'copy-reference' || action === 'copy-link' || action === 'copy-resource') {await this.ui.copyReference(target.closest<HTMLElement>('[data-action]')!); return;}
        if(action?.startsWith('batch-verification-')){await this.batchVerificationAction(action,target);return;}
        if(action==='verification-queue'){await this.openVerificationQueue(this.item?.id);return;}
        if(action==='verification-start'){await this.openVerificationSession();return;}
        if(action==='board-settings' && this.board && (this.options.openSettings||this.options.service)){
            if(this.options.openSettings){await this.options.openSettings(this.board.id);return;}
            const board=this.board,catalog=await this.options.service?.boardSettings?.(board.id)??{fields:[]};
            if(this.abort.signal.aborted || this.boardId!==board.id)return;
            this.settingsEditor={boardId:board.id,revision:board.revision,values:structuredClone(board.settings??{}),catalog};
            this.itemId='';this.drawer.show(boardSettingsForm(this.presentation,board,catalog),'board-settings');this.dirty=true;return;
        }
        if (action === 'automation' && this.board && this.options.service?.automationCatalog) {
            this.automationCatalog = await this.options.service.automationCatalog();
            this.itemId = ''; this.drawer.show(automationForm(this.presentation, this.board, this.automationCatalog), 'automation'); this.dirty = true; return;
        }
        if (action === 'task-edit' && this.item && this.board) {
            const editId=randomUUID(),itemId=this.item.id;
            await this.execute({type:'begin-edit',itemId,editId,leaseMs:300000});
            this.editing={itemId,editId};
            const resources=await this.options.service?.itemResources?.(this.boardId);
            if(resources)resources.selected=this.item.externalRefs?.find(ref=>resources.resources.some(r=>r.reference.system===ref.system&&r.reference.id===ref.id));
            this.drawer.show(editTaskForm(this.presentation,this.board,this.item,editId,resources),'edit:'+itemId);this.dirty=true;return;
        }
        if (action === 'cancel-fix' && target.dataset.fixId && this.options.service?.cancelFix) {
            target.dataset.operationId ??= randomUUID();
            await this.options.service.cancelFix(this.boardId, {fixId: target.dataset.fixId, operationId: target.dataset.operationId});
            this.options.committed?.(); await this.refresh(); return;
        }
        if (action === 'delete-record' && this.recordId) {
            await this.execute({type:'delete-record', recordId:this.recordId}); this.recordId=''; this.drawer.close(); await this.refresh(); return;
        }
        if (action === 'record-control-cancel' && this.recordId && !this.options.service?.controlRecord) {
            await this.execute({type:'cancel-record',recordId:this.recordId}); return;
        }
        if (action?.startsWith('record-control-') && this.recordId && this.options.service?.controlRecord) {
            const control=action.slice('record-control-'.length) as 'pause'|'resume'|'cancel'|'archive'|'delete'|'restart';
            if(['archive','delete','restart'].includes(control)&&!await showConfirmDialog(this.ui.label(control==='archive'?'decisionArchive.help':control==='restart'?'recordRestartHelp':'recordCleanupHelp'),{title:this.ui.label(control==='restart'?'restartDecision':control==='archive'?'archiveDecision':'deleteRecord'),confirmText:this.ui.label('confirmRecord'),cancelText:this.ui.label('cancel')}))return;
            target.dataset.operationId ??= randomUUID();
            await this.options.service.controlRecord(this.boardId, {recordId:this.recordId, operationId:target.dataset.operationId, action:control,expectedRevision:this.recordRevision});
            this.options.committed?.(); await this.refresh(); return;
        }
        if(action==='check-task-configuration'&&this.item){await this.checkTaskConfiguration(target,this.item.id);return;}
        if(action?.startsWith('report-')&&this.item&&await this.inspectReportRecovery(target,this.item.id,action))return;
        if(action==='reload-task-configuration'&&this.item&&this.options.service?.reloadTaskConfiguration){
            await this.reloadConfiguration(target,this.item.id,this.options.service.reloadTaskConfiguration.bind(this.options.service));return;
        }
        if((action?.startsWith('recovery-')||action==='report-resolve')&&this.item&&this.recovery?.itemId===this.item.id) {
            target.dataset.operationId??=randomUUID();
            if(action==='recovery-session'){
                this.operationStage='ui.item.recovery.session';
                const opened=await this.options.service?.openTaskRecovery?.(this.boardId,{itemId:this.item.id,operationId:target.dataset.operationId,
                    ...(target.hasAttribute('data-missing-result')?{expectedRevision:this.recovery.revision}:{})});
                if(!opened?.resourceId)throw Object.assign(new Error('Session unavailable'),{code:opened?.code??'CONTINUATION_SESSION_UNKNOWN'});
                await this.options.openSession(opened.resourceId);return;
            }
            if(action==='recovery-settle-delivery'){
                await this.settleDelivery(target.dataset.operationId,this.item.id,this.recovery.revision);
                return;
            }
            if(action==='recovery-current'&&!await showConfirmDialog(this.ui.label('recoveryUseCurrentConfirm'),{title:this.ui.label('recoveryUseCurrent'),confirmText:this.ui.label('recoveryRetry'),cancelText:this.ui.label('cancel')}))return;
            const result=await this.options.service?.recoverTask?.(this.boardId,{itemId:this.item.id,operationId:target.dataset.operationId,expectedRevision:this.recovery.revision,action:action==='recovery-fix'?'fix':action==='recovery-current'?'retry-current':action==='recovery-recheck'||action==='report-resolve'?'recheck':'retry',sourceItemId:target.dataset.sourceItem,confirmed:action==='recovery-current'});
            if(result?.resourceId)await this.options.openSession(result.resourceId);
            if(result?.state==='blocked'||this.recovery.reportHandoff)delete target.dataset.operationId;
            const status=this.panel().querySelector('[data-recovery-status]');if(status&&result){
                status.textContent=result.state==='blocked'
                    ?result.missing?.length?[this.ui.label('recoveryPrerequisitesMissing'),...result.missing.map(entry=>entry.replace(/^(tool|file):/,''))].join(' · ')
                        :errorText({code:result.code},this.ui.label,'ui.item.recovery')
                    :this.ui.label(result.code==='REPORT_HANDOFF_SETTLEMENT_PENDING'?'reportHandoffPending':result.state==='pending'?'recoveryQueued':'recoveryAccepted');
            }
            if(result?.state==='pending'&&this.recovery.reportHandoff&&target.hasAttribute('data-report-primary')){
                target.dataset.action='report-check-receipt';target.textContent=this.ui.label('reportCheckReceipt');
            }
            this.options.committed?.();return;
        }
        if(action==='task-restart'){await this.restartTask();return;}
        if (action === 'task-fix' && this.options.service?.fixTask) {
            const boardId=target.dataset.progressBoard??this.boardId,itemId=target.dataset.progressItem??this.item?.id;
            if(!itemId)return;
            this.operationStage='ui.task.fix';
            target.dataset.operationId??=randomUUID();
            const started=Date.now();
            const fix=await this.options.service.fixTask(boardId,{itemId,operationId:target.dataset.operationId});
            this.presentation.log?.({stage:'ui.task.fix',operationId:target.dataset.operationId,result:'success',durationMs:Date.now()-started});
            await this.options.openSession(fix.sessionId);return;
        }
        if (action?.startsWith('task-') && this.item) {
            if(action==='task-cancel'){const pending=this.pending?.request.command;target.dataset.controlId??=pending?.type==='request-control'&&pending.itemId===this.item.id&&pending.action==='cancel'?pending.controlId:randomUUID();await this.execute({type:'request-control',itemId:this.item.id,controlId:target.dataset.controlId,action:'cancel'});}
            else if(action==='task-delete') {if(!await this.confirmItemCleanup('delete'))return;await this.execute({type:'delete-item',itemId:this.item.id}); this.itemId=''; this.drawer.close(); await this.refresh();}
            else if(action==='task-run')await this.execute({type:'request-run',itemId:this.item.id});
            else if(action==='task-pause'||action==='task-resume')await this.execute({type:'request-control',itemId:this.item.id,controlId:randomUUID(),action:action==='task-pause'?'pause':'resume'});
            return;
        }
        if (action === 'cancel-board' && this.board && this.options.service?.cancelBoard) {
            this.drawer.show(`${panelHeader(this.presentation,this.ui.label('cancelBoard'),this.board)}<p>${escapeHTML(this.ui.label('cancelBoardHelp'))}</p>${this.ui.button('confirm-cancel-board','cancelBoard')}`, 'cancel-board');return;
        }
        if (action === 'confirm-cancel-board' && this.board && this.options.service?.cancelBoard) {
            target.dataset.operationId ??= randomUUID();
            await this.options.service.cancelBoard(this.boardId,{operationId:target.dataset.operationId,expectedRevision:this.board.revision});
            this.drawer.close();this.options.committed?.();await this.refresh();return;
        }
        if (action === 'new-board') {await this.showBoardForm(); return;}
        if(action==='record-priority'||action==='cancel-record-priority'){const form=this.panel().querySelector<HTMLFormElement>('[data-form=record-priority]');if(form){form.hidden=action!=='record-priority';this.dirty=!form.hidden;if(!form.hidden)form.querySelector('select')?.focus();}return;}
        if (action === 'show-item-details') {const menu=target.closest<HTMLDetailsElement>('details[data-popover]');if(menu)menu.open=false;const details=this.panel().querySelector<HTMLDetailsElement>('[data-item-details]');if(details){details.hidden=false;details.open=true;details.scrollIntoView?.({block:'nearest'});}return;}
        if (action === 'children-next' || action === 'children-first') {await this.showChildren(this.generation, action === 'children-next' ? target.dataset.cursor : undefined); return;}
        if (action === 'new-child' && this.board && this.item && childType(this.board, this.item)) {
            await this.showItemForm(this.item);return;
        }
        if (action === 'new-item' && this.board) {
            if(this.recordKind==='decision'||this.recordDetailKind==='decision')await this.startDecisionConversation(target);
            else await this.showItemForm();return;
        }
        if(action==='new-decision'){await this.startDecisionConversation(target);return;}
        if (action === 'new-log') {
            this.recordId = ''; this.drawer.show(this.ui.logForm(this.board!, this.itemId), action); this.dirty = true; return;
        }
        if ((action === 'run-record' || action === 'run-record-separate') && this.options.service?.runRecord) {
            const record = await this.options.service.record(this.boardId, this.recordId);
            target.dataset.operationId ??= randomUUID();
            await this.options.service.runRecord(this.boardId, {operationId: target.dataset.operationId, recordId: record.id, expectedRevision: record.revision, placement: action === 'run-record-separate' ? 'new-board' : 'current-board'});
            this.options.committed?.(); await this.refresh(); return;
        }
                if (action === 'records-next' || action === 'records-first') {this.decisionSelection.clear();this.recordCursor = action === 'records-next' ? this.recordPage?.nextCursor : undefined; await this.refresh(); return;}
        if ((action === 'confirm-record' || action === 'reject-record') && this.recordId) {await this.execute({type: 'review-record', recordId: this.recordId, accept: action === 'confirm-record'}); return;}
        if (action === 'next' || action === 'first') {this.query.cursor = action === 'next' ? this.page?.nextCursor : undefined; await this.refresh(); return;}
        if (action === 'refresh-item-operations') {await this.loadOperations(this.generation); this.options.changed?.(); return;}
        if (action === 'refresh') {this.resources.invalidate();await this.refresh(); return;}
        if(action==='archive'&&!await this.confirmItemCleanup('archive'))return;
        if (action && this.item) await this.execute(actionCommand(action, this.item));
    }
    private async confirmItemCleanup(action:'archive'|'delete'):Promise<boolean> {
        if(!this.item||!this.board)return false;
        const items:import('@nestos/kanban/contracts').KanbanItemSummary[]=[];let cursor:string|undefined;
        do{const page=await this.options.service!.query(this.boardId,{view:'all',excludeArchived:true,limit:200,cursor});items.push(...page.items);cursor=page.nextCursor;}while(cursor);
        const ids=new Set([this.item.id]);
        for(let pass=0;pass<items.length;pass++)for(const row of items)if(row.planning.parentId&&ids.has(row.planning.parentId))ids.add(row.id);
        const rows=items.filter(row=>ids.has(row.id)),dependents=items.filter(row=>!ids.has(row.id)&&!['completed','cancelled'].includes(row.status)&&row.planning.dependencies.some(id=>ids.has(id)));
        if(action==='delete'&&dependents.length){
            const open=await showConfirmDialog(this.ui.label('deleteDependencyHelp')+'\n'+dependents.map(row=>kanbanReference(this.board!,row)+' · '+row.title).join('\n'),{title:this.ui.label('taskAction.delete'),confirmText:this.ui.label('viewDependencies'),cancelText:this.ui.label('close')});
            if(open){const id=dependents[0].id;if(this.options.navigate)await this.options.navigate(`/board/${encodeURIComponent(this.boardId)}/${encodeURIComponent(id)}`);else{this.itemId=id;await this.showItem();}}return false;
        }
        const message=this.ui.label(action==='delete'?'deleteTaskConfirm':'archiveTaskConfirm')+(rows.length>1?'\n'+this.ui.label('cleanupIncludesChildren')+'\n'+rows.map(row=>kanbanReference(this.board!,row)+' · '+row.title).join('\n'):'');
        return showConfirmDialog(message,{title:this.ui.label(action==='delete'?'taskAction.delete':'archiveItem'),confirmText:this.ui.label(action==='delete'?'taskAction.delete':'archiveItem'),cancelText:this.ui.label('cancel')});
    }
    private async openReference(reference: string): Promise<void> {
        if (this.dirty) throw new Error(this.ui.label('unsaved'));
        const target = await this.options.service!.resolve(reference);
        if (this.options.navigate) {
            const leaf = target.recordId ? '/@record/' + encodeURIComponent(target.recordId) : target.itemId ? '/' + encodeURIComponent(target.itemId) : '';
            await this.options.navigate(`/board/${encodeURIComponent(target.boardId)}${leaf}`); return;
        }
        this.closePanel(); this.boardId = target.boardId; this.itemId = target.itemId ?? ''; this.recordId = target.recordId ?? '';
        this.recordKind = undefined; this.recordCursor = undefined; this.query = {view:'all',excludeArchived:true,groupBy:'management',limit:50};
        await this.refresh();
        this.options.activated?.();
    }
    private async navigate(id: string, kind?: 'decision'): Promise<void> {
        this.boardId = id; this.itemId = ''; this.recordKind = kind; this.recordCursor = undefined; this.query = {view:'all',excludeArchived:true,groupBy:'management',limit:50}; this.closePanel(); await this.refresh();
    }
    private async submit(event: Event): Promise<void> {
        if (this.unavailable) throw new Error(this.ui.label('resourceUnavailable'));
        const form = event.target as HTMLFormElement, kind = form.dataset.form, data = new FormData(form);
        form.dataset.resourceId ??= randomUUID();
        if (!form.reportValidity()) return;
        if(kind==='record-priority'&&this.recordId){this.operationStage='ui.record.priority';const raw=value(data,'priority');await this.execute({type:'set-record-priority',recordId:this.recordId,priority:raw===''?null:Number(raw) as 0|1|2|3|4});return;}
        if(kind==='task-harness-recovery'){await this.submitTaskHarnessRecovery(form,data,form.dataset.resourceId);return;}
        if(kind==='decision-harness-recovery'){await this.submitDecisionHarnessRecovery(form,data);return;}
        if(kind==='decision-conversation') {
            const selected={...selectedDecisionResources(data),harnessModels:selectedDecisionHarnessModels(data),recurrence:readDecisionRecurrence(data),...(data.get('decisionRunMode')==='manual'?{manualStart:true as const}:{})},{resources,primaryResource}=selected;
            if(this.decisionOperation?.selectScope)this.decisionOperation={...this.decisionOperation,...selected,selectScope:false};
            this.decisionOperation??={boardId:this.loopCreationBoard??this.boardId,id:randomUUID(),...(this.loopSource?{sourceSession:this.loopSource}:{}),...selected};
            if(JSON.stringify(this.decisionOperation.resources)!==JSON.stringify(resources)||JSON.stringify(this.decisionOperation.primaryResource)!==JSON.stringify(primaryResource))throw Object.assign(new Error('Frozen selection changed'),{code:'DECISION_PROJECT_SELECTION_FROZEN'});
            if(JSON.stringify(this.decisionOperation.moduleIds)!==JSON.stringify(selected.moduleIds))throw Object.assign(new Error('Frozen module selection changed'),{code:'DECISION_MODULE_SELECTION_FROZEN'});
            if(this.decisionOperation.manualStart!==selected.manualStart||JSON.stringify(this.decisionOperation.recurrence??null)!==JSON.stringify(selected.recurrence))throw Object.assign(new Error('Frozen execution mode changed'),{code:'DECISION_RUN_MODE_FROZEN'});
            if(JSON.stringify(this.decisionOperation.harnesses)!==JSON.stringify(selected.harnesses)||JSON.stringify(this.decisionOperation.harnessModels)!==JSON.stringify(selected.harnessModels))throw Object.assign(new Error('Frozen Harness selection changed'),{code:'DECISION_HARNESS_SELECTION_FROZEN'});
            await this.createDecisionConversation();return;
        }
        if (kind === 'item-operation' || kind === 'operation-binding'||kind==='item-operation-skip'||kind==='item-operation-cancel'||kind==='item-operation-reconcile') {await this.submitOperation(form, data, kind === 'operation-binding',kind==='item-operation-skip',kind==='item-operation-cancel',kind==='item-operation-reconcile'); return;}
        if (kind === 'reference') {await this.openReference(value(data, 'reference')); return;}
        if (kind === 'decision-search') {
            const search=value(data,'search').trim()||undefined;
            if(this.loopCatalog){
                this.loopFilters={...this.loopFilters,search};
                this.loopCatalogOffset=0;
                this.renderLoopCatalog();
            }else await this.updateDecisionFilters({...this.decisionFilters,search});
            this.content().querySelector<HTMLButtonElement>('.kanban__filter-submit')?.focus({preventScroll:true});
            return;
        }
        if (kind === 'filter') {
            if (this.dirty) throw new Error(this.ui.label('unsaved'));
            this.operationStage='ui.board.filter';
            this.query = {phase:(value(data,'phase')||undefined) as KanbanSessionActivityQuery['phase'], view: value(data, 'view') as KanbanSessionActivityQuery['view'],excludeArchived:value(data,'view')!=='archive',groupBy:value(data,'view')==='archive'?undefined:'management',execution:(value(data,'execution')||'all') as KanbanSessionActivityQuery['execution'], search: value(data, 'search'), area: value(data, 'area') || undefined, milestone: value(data, 'milestone') || undefined, limit: 50};
            await this.refresh();
            this.content().querySelector<HTMLButtonElement>('.kanban__filter-submit')?.focus({preventScroll:true});
            return;
        }
        if (kind === 'board' && this.actor && this.options.service) {
            const created = await this.options.service.create(boardInput(data, this.actor));
            this.options.committed?.(); this.dirty = false; await this.navigate(created.id); return;
        }
        if(kind==='defer-verification'||kind==='verification-result'){
            const submitter=(event as SubmitEvent).submitter;
            if(submitter instanceof HTMLButtonElement && submitter.name==='outcome')data.set('outcome',submitter.value);
            await this.saveVerification(kind,data,form.dataset.resourceId);return;
        }
        if(kind==='board-settings' && this.board && this.settingsEditor){
            const editor=this.settingsEditor;if(editor.boardId!==this.board.id)throw new Error('BOARD_CHANGED');
            const command=boardSettingsCommand(data,editor.catalog,editor.values),fingerprint=JSON.stringify(command);
            this.pending??={boardId:editor.boardId,fingerprint,request:{operationId:randomUUID(),expectedRevision:editor.revision,command}};
            await this.execute(command);return;
        }
        if (kind === 'automation' && this.automationCatalog) {
            await this.execute({type: 'configure-automation', settings: {enabled: data.has('enabled'), autoAccept: data.has('autoAccept'),
                ...(value(data, 'preparation') ? {preparation: JSON.parse(value(data, 'preparation')),
                    preparationOptions: Object.fromEntries([...data.entries()].filter(([key]) => key.startsWith('preparation-option-'))
                        .map(([key, value]) => [key.slice('preparation-option-'.length), String(value)]))} : {}),
                planner: JSON.parse(value(data, 'planner')), executor: JSON.parse(value(data, 'executor')),
                coordinator: this.automationCatalog.coordinator, worker: this.automationCatalog.worker}}); return;
        }
        if(kind==='task-reply'&&this.item&&this.options.service?.replyTask) {
            const content=value(data,'content').trim();
            if(!content)return;
            const replyTo=value(data,'replyTo');
            const attemptId=form.querySelector<HTMLOptionElement>('select[name="replyTo"] option:checked')?.dataset.attemptId??value(data,'attemptId');
            const identity=JSON.stringify([attemptId,replyTo,content]);
            if(form.dataset.replyContent!==identity)form.dataset.resourceId=randomUUID();
            form.dataset.replyContent=identity;
            this.operationStage='ui.task.recovery.reply';
            await this.options.service.replyTask(this.boardId,{itemId:this.item.id,attemptId,replyTo,operationId:form.dataset.resourceId,content});
            this.dirty=false;this.options.committed?.();await this.refresh();return;
        }
        if (kind==='manual-task'&&this.item) {
            this.operationStage='ui.task.manual-settlement';
            const outcome=((event as SubmitEvent).submitter as HTMLButtonElement|null)?.value==='cancelled'?'cancelled':'completed';
            const label=this.ui.label('manualTask.cancel');
            if(outcome==='cancelled'&&!await showConfirmDialog(this.ui.label('manualTask.cancelConfirm'),
                {title:label,confirmText:label,cancelText:this.ui.label('close')}))return;
            const note=value(data,'note').trim();
            await this.execute({type:'settle-manual-task',itemId:this.item.id,outcome,...(note?{note}:{})});
            return;
        }
        if(kind==='save-edit'&&this.item) {
            const planning=formCommand('plan',data,this.board!,this.item);
            if(planning.type!=='plan-item')return;
            await this.execute({type:'save-edit',launchMode:value(data,'launchMode') as 'automatic'|'manual',itemId:this.item.id,editId:value(data,'editId'),title:value(data,'title'),responsibility:value(data,'responsibility'),acceptance:value(data,'acceptance'),planning:planning.planning,externalRefs:[...(this.item.externalRefs??[]).filter(ref=>!value(data,'itemResource')||ref.system!==JSON.parse(value(data,'itemResource')).system),...(value(data,'itemResource')?[JSON.parse(value(data,'itemResource'))]:[])]});
            this.editing=undefined;return;
        }
        if (kind === 'amendment') data.set('amendmentId', form.dataset.amendment ?? '');
        if (kind === 'record-link' && this.recordId) {await this.execute({type: 'link-record', recordId: this.recordId, itemId: value(data, 'itemId')}); return;}
        if (kind && this.board) {
            await this.execute(formCommand(kind, data, this.board, this.item, form.dataset.resourceId),kind==='message'?()=>form.reset():undefined);
        }
    }
    private async showItemForm(parent?:KanbanItem):Promise<void> {
        if(parent&&(kanbanTaskType(parent)!=='coordination'||parent.planning?.parentId))throw Object.assign(new Error('Execution tasks cannot contain children'),{code:'EXECUTION_CANNOT_HAVE_CHILDREN'});
        const board=this.board,generation=this.generation;if(!board)return;
        const resources=await this.options.service?.itemResources?.(board.id,parent?.id);
        if(this.abort.signal.aborted||generation!==this.generation)return;
        this.itemId='';this.drawer.show(this.ui.newItemForm(board,parent,resources),parent?'new-child':'new-item');this.dirty=true;
    }
    private async retryPlanning(): Promise<void> {
        const item = this.item;
        if (!item || this.itemArchived || !canRetryPlanning(item) || this.currentPlanningRetry()) return;
        const retry: PlanningRetry = {boardId: this.boardId, itemId: item.id, itemRevision: item.revision, previousEpoch: item.launch?.analysisEpoch,
            retryId: randomUUID(), phase: 'submitting', since: Date.now()};
        this.planningRetry = retry;
        this.renderPlanningRetry();
        this.operationStage = 'ui.planning.retry';
        try {
            await this.execute({type: 'retry-analysis', itemId: item.id, retryId: retry.retryId}, () => {
                retry.phase = 'accepted'; retry.since = Date.now(); this.renderPlanningRetry();
            });
        } catch (error) {await this.planningRetryFailed(retry, error);}
    }
    private currentPlanningRetry(): PlanningRetry | undefined {
        const retry = this.planningRetry;
        return retry?.boardId === this.boardId && retry.itemId === this.itemId ? retry : undefined;
    }
    private observePlanningRetry(item: KanbanItem): void {
        const retry = this.currentPlanningRetry();
        if (!retry) return;
        const epoch = item.launch?.analysisEpoch;
        if (epoch !== retry.retryId && (item.revision <= retry.itemRevision || epoch === retry.previousEpoch)) return;
        if (this.pendingPlanningRetry(retry)) this.pending = undefined;
        if (epoch === retry.retryId && observedPlanningRetry(item)) retry.phase = 'accepted';
        else this.planningRetry = undefined;
    }
    private pendingPlanningRetry(retry: PlanningRetry): boolean {
        const command = this.pending?.request.command;
        return this.pending?.boardId === retry.boardId && command?.type === 'retry-analysis' && command.retryId === retry.retryId;
    }
    private renderPlanningRetry(): void {
        clearTimeout(this.planningRetryTimer);
        if (!this.item || this.item.id !== this.itemId || this.itemArchived || this.abort.signal.aborted || !this.panel()?.querySelector('[data-planning-retry]')) return;
        const view = planningRetryView(this.presentation, this.item, this.currentPlanningRetry());
        this.setSection('[data-planning-retry]', view.html);
        if (this.visible && view.wait !== undefined) this.planningRetryTimer = setTimeout(() => this.renderPlanningRetry(), view.wait);
    }
    private async planningRetryFailed(retry: PlanningRetry, error: unknown): Promise<void> {
        const stage = 'ui.planning.retry', value = error as {code?: string; remoteCode?: string; outcome?: string};
        if (retry.phase === 'accepted') {
            this.reportRead('ui.planning.retry.refresh', error, retry.retryId, retry.since);
            this.renderPlanningRetry();
            return;
        }
        const code = value?.remoteCode ?? value?.code;
        if (value?.outcome !== 'unknown' && ['ANALYSIS_NOT_RETRYABLE', 'ANALYSIS_CLARIFICATION_PENDING', 'REVISION_CONFLICT'].includes(code ?? '')) {
            if (this.pendingPlanningRetry(retry)) this.pending = undefined;
            this.planningRetry = undefined;
            await this.refresh();
            if (!this.item || !canRetryPlanning(this.item)) return;
        } else if (this.pendingPlanningRetry(retry)) {
            retry.phase = 'unknown';
            this.reportRead(stage, error, retry.retryId, retry.since);
            this.renderPlanningRetry();
            return;
        }
        this.planningRetry = undefined;
        this.renderPlanningRetry();
        this.operationStage = stage;
        throw error;
    }
    private async execute(command: KanbanCommand, committed?: () => void): Promise<void> {
        if (this.unavailable) throw new Error(this.ui.label('resourceUnavailable'));
        if (!this.board || !this.options.service) return;
        if (command.type === 'review') {
            const workflow = await this.options.service.workflow(this.board.id);
            const dispatch = Object.values(workflow.dispatches).find(dispatch => dispatch.itemId === ('itemId' in command ? command.itemId : '') && dispatch.outcome === 'succeeded');
            if (dispatch) command = {type: 'accept-execution', dispatchId: dispatch.id, accept: command.accept};
        }
        const fingerprint = JSON.stringify(command);
        if (this.pending && (this.pending.boardId !== this.board.id || this.pending.fingerprint !== fingerprint)) throw Object.assign(new Error('Pending write'), {code: 'WRITE_OUTCOME_UNKNOWN'});
        this.pending ??= {boardId: this.board.id, fingerprint, request: {operationId: randomUUID(), expectedRevision: this.board.revision, command}};
        const previousIds = command.type === 'create-item' ? new Set(this.board.items.map(item => item.id)) : undefined;
        let result: KanbanBoardSummary;
        try {result = await this.options.service.execute(this.board.id, this.pending.request);}
        catch (error) {
            if ((error as Error)?.name === 'KanbanError' || (error as {outcome?: string})?.outcome === 'not-committed') this.pending = undefined;
            throw error;
        }
        this.pending = undefined; committed?.(); this.options.committed?.();
        if (command.type === 'configure-automation' || command.type==='configure-board-settings') this.closePanel();
        this.dirty = false; this.query.cursor = undefined; this.recordCursor = undefined;
        if(command.type==='message'&&this.item&&this.item.id===command.itemId){
            this.board={...this.board,revision:result.revision};
            this.eventRead=undefined;
            await this.loadComments(this.generation,this.item,true);
            return;
        }
        if (command.type === 'create-item') {
            const createdId = command.item.id ?? result.items.find(item => !previousIds!.has(item.id))?.id;
            if (!createdId) throw Object.assign(new Error('Created item identity missing'), {code:'CREATED_ITEM_ID_MISSING'});
            this.itemId = createdId;
        }
        if (command.type === 'append-record') {this.recordId = command.record.id; this.itemId = ''; this.item = undefined;}
        await this.refresh();
    }
    private async showBatchVerification(generation=this.generation,background=false):Promise<void>{
        const service=this.options.service;
        if(!service?.batchVerification){this.content().textContent=this.ui.label('unavailable');return;}
        this.operationStage='ui.batch-verification.read';
        const page=await service.batchVerification(this.boardId,this.batchVerificationCursor,this.selectedVerificationBatch);
        if(!this.alive(generation))return;
        const signature=JSON.stringify([this.boardId,this.batchVerificationCursor,this.selectedVerificationBatch,page]);
        if(background&&signature===this.batchVerificationSignature)return;
        const scroller=this.content().querySelector<HTMLElement>('.kanban__verification-body');
        const scrollTop=this.batchVerificationSignature?scroller?.scrollTop??0:0;
        this.batchVerificationSignature=signature;
        this.content().innerHTML=batchVerificationView(this.presentation,page,this.boardId,!!service.runBatchVerification,
            !!service.configureBatchVerification,this.options.sessionUrl,this.batchVerificationCursor,this.selectedVerificationBatch,!!service.waiveBatchVerification&&page.canWaive===true);
        const nextScroller=this.content().querySelector<HTMLElement>('.kanban__verification-body');
        if(nextScroller&&scrollTop)nextScroller.scrollTop=scrollTop;
        this.options.selected(this.getActiveResourceId());this.mountHeaderActions();
    }
    private async batchVerificationAction(action:string,target:HTMLElement):Promise<void>{
        const service=this.options.service;
        if(action==='batch-verification-task'||action==='batch-verification-open'){
            const path=action==='batch-verification-open'?target.dataset.verificationPath!:
                '/board/'+encodeURIComponent(target.dataset.batchBoard!)+'/'+encodeURIComponent(target.dataset.batchTask!);
            if(this.options.navigate)await this.options.navigate(path);else await this.loadResource(path);
            return;
        }
        this.operationStage='ui.'+action;
        if(action==='batch-verification-waive'&&!await this.waiveVerification(target))return;
        if(action==='batch-verification-run'){
            target.dataset.operationId??=randomUUID();
            await service?.runBatchVerification?.(this.boardId,target.dataset.operationId);
        }
        if(action==='batch-verification-policy'){
            const enabled=target.dataset.autoRepair==='true';
            if(!target.dataset.operationId&&enabled&&!await showConfirmDialog(this.ui.label('batchVerification.autoRepairConfirm')))return;
            target.dataset.operationId??=randomUUID();
            await service?.configureBatchVerification?.(this.boardId,target.dataset.operationId,enabled);
        }
        this.batchVerificationCursor=action==='batch-verification-older'?target.dataset.cursor:undefined;
        await this.showBatchVerification();
    }
    private async waiveVerification(target:HTMLElement):Promise<boolean>{
        const service=this.options.service,board=this.boardId;
        if(!service?.waiveBatchVerification)return false;
        const card=target.closest<HTMLElement>('[data-verification-result]');
        const selected=[...card?.querySelectorAll<HTMLInputElement>('input[data-waive-case]:checked')??[]].map(el=>el.dataset.waiveCase!);
        const preview=selected.length?selected:[...card?.querySelectorAll<HTMLInputElement>('input[data-waive-case]')??[]].map(el=>el.dataset.waiveCase!);
        const reason=await requestVerificationWaiverReason(this.presentation,target.dataset.waiverReason,preview);
        if(!reason||board!==this.boardId||!target.isConnected)return false;
        const key=JSON.stringify([reason,selected]);
        if(target.dataset.waiverKey!==key)target.dataset.operationId=randomUUID();
        target.dataset.waiverReason=reason;
        target.dataset.waiverKey=key;
        await service.waiveBatchVerification(board,{
            operationId:target.dataset.operationId!,batchId:target.dataset.verificationBatch!,entryId:target.dataset.verificationEntry!,reason,
            ...(selected.length?{caseIds:selected}:{}),
        });
        return true;
    }
    private async openVerificationQueue(itemId?:string):Promise<void> {
        const board=await this.options.service?.read(this.boardId);
        if(!board||board.id!==this.boardId||this.abort.signal.aborted)return;
        this.verificationBoard=board;
        this.drawer.show(verificationQueue(this.presentation,board.deferredVerifications??[],!!this.options.openVerificationSession,itemId),'verification-queue');
    }
    private async openVerificationSession():Promise<void> {
        const entries=this.verificationBoard?.deferredVerifications?.filter(row=>row.result?.outcome!=='passed')??[];
        if(!entries.length||!this.options.openVerificationSession)return;
        const heading=this.ui.label('verificationSessionInstructions');
        const checklist=entries.map((entry,index)=>`${index+1}. ${entry.title}
${entry.instructions}`).join('\n\n');
        await this.options.openVerificationSession(this.ui.label('verificationQueue'),heading+'\n\n'+checklist);
    }
    private async saveVerification(kind:string,data:FormData,operationId:string):Promise<void> {
        const board=this.verificationBoard;
        if(!board||board.id!==this.boardId||!this.options.service)return;
        const itemId=value(data,'itemId');
        const command:KanbanCommand=kind==='defer-verification'
            ? {type:'defer-verification',verification:{id:operationId,title:value(data,'title'),instructions:value(data,'instructions'),...(itemId?{itemId}:{})}}
            : {type:'record-verification-result',verificationId:value(data,'verificationId'),outcome:value(data,'outcome') as 'passed'|'failed',evidence:value(data,'evidence')};
        this.operationStage='ui.verification.save';
        await this.options.service.execute(board.id,{operationId,expectedRevision:board.revision,command});
        this.dirty=false;this.options.committed?.();await this.openVerificationQueue(itemId||undefined);
    }
    private async run(action: () => Promise<void>): Promise<void> {
        if (this.busy || this.abort.signal.aborted) return;
        const operationId = randomUUID(), started = Date.now();
        this.operationStage = 'ui.operation';
        this.generation++; this.busy = true; this.status(this.ui.label('loading')); this.error(''); this.options.editor.setAttribute('aria-busy', 'true');
        let succeeded = false;
        try {await action(); succeeded = true;}
        catch (error) {
            const raw = (error as {code?: unknown})?.code;
            try {this.presentation.log?.({operationId, stage: this.operationStage, result: 'failure', ...failureDetails(error), code: typeof raw === 'string' && /^[A-Z][A-Z0-9_]{0,79}$/.test(raw) ? raw : 'KANBAN_OPERATION_FAILED', durationMs: Date.now() - started});} catch { /* Reporting cannot alter drafts. */ }
            if (!this.abort.signal.aborted) this.error(errorText(error, this.ui.label, this.operationStage));
        }
        finally {
            this.busy = false;
            if (!this.abort.signal.aborted) {
                this.status(''); this.options.editor.removeAttribute('aria-busy'); this.options.editor.inert = false; this.mountHeaderActions(); this.drawer.flushFocus(); this.options.changed?.();
                if (succeeded && this.invalid && this.visible && !this.dirty) this.refreshInBackground();
            }
        }
    }
    private navigationTarget(target: HTMLElement): string | undefined {
        if (target.dataset.board) return !this.boardId&&this.recordResource?decisionListPath(target.dataset.board,this.recordResource):`/board/${encodeURIComponent(target.dataset.board)}${!this.boardId||target.closest('.kanban__board-list')?'/@decision':''}`;
        const board = `/board/${encodeURIComponent(this.boardId)}`;
        if (target.dataset.item) return `${board}/${encodeURIComponent(target.dataset.item)}`;
        if (target.dataset.record) return `${board}/@record/${encodeURIComponent(target.dataset.record)}`;
        if (target.dataset.context) return target.dataset.context==='decision'?decisionListPath(this.boardId,this.recordResource):board + (target.dataset.context === 'board' ? '' : '/@' + target.dataset.context);
    }
    private mountHeaderActions(): void {
        for (const [slot, release] of this.windowMounts) if (!this.options.editor.contains(slot)) {release(); this.windowMounts.delete(slot);}
        if (this.options.mountTitleBar) {
            for (const header of this.options.editor.querySelectorAll<HTMLElement>('[data-titlebar]')) if (!this.windowMounts.has(header)) this.mountTitleBar(header);
            return;
        }
        for (const slot of this.options.editor.querySelectorAll<HTMLElement>('[data-window-navigation]')) {
            if (!this.windowMounts.has(slot) && this.options.mountWindowList) this.windowMounts.set(slot, this.options.mountWindowList(slot));
        }
        for (const header of this.options.editor.querySelectorAll<HTMLElement>('[data-titlebar]')) if (!this.windowMounts.has(header)) this.mountDefaultTitleBar(header);
    }
    private mountDefaultTitleBar(header: HTMLElement): void {
        const back = header.querySelector<HTMLElement>('[data-titlebar-back]') ?? undefined;
        const title = header.querySelector<HTMLElement>('[data-titlebar-title]') ?? undefined;
        back?.classList.add('ui-nav-button'); header.querySelector('.kanban__menu > summary')?.classList.add('ui-nav-button');
        const view = mountSharedTitleBar(header, {
            title, back,
            leading: [...header.querySelectorAll<HTMLElement>('[data-navigation] > button')],
            trailing: [...header.querySelectorAll<HTMLElement>('[data-window-navigation]')],
            actions: [...header.querySelectorAll<HTMLElement>('.kanban__desktop-create, [data-titlebar-action], :scope > [data-action=new-board]')],
            menu: header.querySelector<HTMLElement>('.kanban__menu') ?? undefined,
        });
        view.element.dataset.titlebarSlot = ''; header.dataset.titlebarHost = 'true';
        view.update({title: title?.textContent ?? ''});
        const releaseIdentity=mountDetailIdentity(header,title);
        this.windowMounts.set(header, () => {releaseIdentity();view.destroy(); delete header.dataset.titlebarHost;});
    }
    private mountTitleBar(header: HTMLElement): void {
        const slot = document.createElement('div'); slot.dataset.titlebarSlot = ''; header.prepend(slot); header.dataset.titlebarHost = 'true';
        const release = this.options.mountTitleBar!(slot, {
            contextEmbedded: !!header.querySelector('.kanban__panel-reference'),
            title: header.querySelector<HTMLElement>('[data-titlebar-title]') ?? undefined,
            back: header.querySelector<HTMLElement>('[data-titlebar-back]') ?? undefined,
            menu: header.querySelector<HTMLElement>('.kanban__menu') ?? undefined,
            actions: [...header.querySelectorAll<HTMLElement>('.kanban__desktop-create, [data-titlebar-action], :scope > [data-action=new-board]')],
        });
        const releaseIdentity=mountDetailIdentity(header,header.querySelector<HTMLElement>('[data-titlebar-title]')??undefined);
        this.windowMounts.set(header, () => {releaseIdentity();release(); slot.remove(); delete header.dataset.titlebarHost;});
    }
    private async controlConversation(target:HTMLElement,action:'dismiss-attention'|'cleanup-reference'):Promise<void> {
        const service=this.options.service;if(!service?.controlRecordConversation)return;
        if(action==='cleanup-reference'&&!await showConfirmDialog(this.ui.label('cleanupConversationReferenceHelp'),{title:this.ui.label('cleanupConversationReference'),confirmText:this.ui.label('cleanupConversationReference'),cancelText:this.ui.label('keepConversationReference')}))return;
        const conversationId=target.dataset.conversationId!,fingerprint=target.dataset.conversationFingerprint!,key=JSON.stringify([this.boardId,conversationId,action,fingerprint]);
        if(!this.cleanupRequests.has(key))this.cleanupRequests.set(key,randomUUID());
        await service.controlRecordConversation(this.boardId,{conversationId,fingerprint,action,operationId:this.cleanupRequests.get(key)!,...(action==='cleanup-reference'?{confirmed:true}:{})});
        this.options.committed?.();await this.refresh();
    }
    private async settleDelivery(operationId:string,itemId:string,expectedRevision:string):Promise<void>{
        const service=this.options.service;
        if(!service?.recoverTask)return;
        const title=this.ui.label('recoverySettleDelivery');
        if(!await showConfirmDialog(this.ui.label('recoverySettleDeliveryConfirm'),{title,confirmText:title,cancelText:this.ui.label('cancel')}))return;
        this.operationStage='ui.item.recovery.delivery-settle';
        await service.recoverTask(this.boardId,{operationId,itemId,expectedRevision,action:'settle-delivery',confirmed:true});
        this.options.committed?.();
        await this.refresh();
    }

    private async restartTask():Promise<void> {
        const service=this.options.service,item=this.item;if(!item||!service?.previewTaskRestart||!service.restartTask)return;
        let saved=this.restartRequest;
        if(!saved||saved.boardId!==this.boardId||saved.request.itemId!==item.id) {
            const preview=await service.previewTaskRestart(this.boardId,item.id);
            const message=this.ui.label('restartTaskHelp')+'\n'+preview.affected.map(row=>(row.number?'#'+row.number+' · ':'')+row.title).join('\n');
            if(!await showConfirmDialog(message,{title:this.ui.label('restartTask'),confirmText:this.ui.label('restartTask'),cancelText:this.ui.label('cancel')}))return;
            saved={boardId:this.boardId,request:{operationId:randomUUID(),itemId:item.id,version:preview.version,confirmed:true}};this.restartRequest=saved;
        }
        const result=await service.restartTask(saved.boardId,saved.request);if(result.state==='restarted')this.restartRequest=undefined;
        this.options.committed?.();await this.refresh();
    }
    private closePanel(): void {clearTimeout(this.planningRetryTimer);this.recordDetailKind=undefined;this.dirty = false; this.itemId = ''; this.recordId = ''; this.item = undefined; this.drawer.close();}
    private async requestClose(explicit: boolean): Promise<void> {
        if (this.unavailable) {
            if (this.dirty && !explicit) throw new Error(this.ui.label('unsaved'));
            this.closePanel(); this.options.changed?.(); return;
        }
        if (this.editing && explicit) {await this.execute({type:'end-edit',...this.editing});this.editing=undefined;}
        if (this.dirty && !explicit) throw new Error(this.ui.label('unsaved'));
        if (this.options.navigate && this.boardId && (this.itemId || this.recordId)) {
            if (this.dirty) this.closePanel();
            await this.options.navigate(`/board/${encodeURIComponent(this.boardId)}`); return;
        }
        const deferred=!!this.itemId&&!this.page&&!!this.options.service?.taskSnapshot;
        this.closePanel(); if(deferred)await this.refresh();else void this.refreshActivity(this.generation); this.options.selected(this.getActiveResourceId());
    }
    private alive(generation: number): boolean {return generation === this.generation && !this.abort.signal.aborted;}
    private content(): HTMLElement {return this.options.editor.querySelector('[data-content]')!;}
    private panel(): HTMLElement {return this.options.editor.querySelector('[data-panel]')!;}
    private status(message: string): void {this.options.editor.querySelector('[data-status]')!.textContent = message;}
    private error(message: string, backgroundRead = false): void {
        this.backgroundReadError = backgroundRead;
        const error = this.options.editor.querySelector<HTMLElement>('[data-error]')!; error.textContent = message; error.hidden = this.drawer?.open ?? false;
        const panelError = this.options.editor.querySelector('[data-panel-error]'); if (panelError) panelError.textContent = message;
        const executionError=this.options.editor.querySelector<HTMLElement>('[data-execution-error]');
        if(executionError) {
            executionError.textContent=message;executionError.hidden=!message;
            if(message) {const panel=this.panel(),bottom=executionError.getBoundingClientRect().bottom,edge=panel.getBoundingClientRect().bottom;if(bottom>edge) panel.scrollTop+=bottom-edge+12;}
        }
        this.options.editor.querySelector<HTMLElement>('[data-retry]')!.hidden = !message || (this.drawer?.open ?? false);
    }
}
function coordinationStatus(label:(key:string)=>string,coordination?:{state:string;code?:string}):string {
    if(!coordination||!['failed','unknown'].includes(coordination.state))return '';
    const {state,code}=coordination;
    const key=code==='WORKSPACE_INPUT_REQUIRED'?'taskPhase.waiting-input':state==='failed'?'coordinationFailed':'taskPhase.unknown';
    const reason=code==='CONTEXT_BINDING_CHANGED'?label('coordinationBindingChanged'):code;
    return `<p role="status">${escapeHTML(label(key))}${reason?' · '+escapeHTML(reason):''}</p>`;
}

function readFailureLabel(stage: string): string {
    if (stage === 'ui.record.planning-sessions') return 'readError.recordSessions';
    if (stage === 'ui.item.coordination') return 'readError.coordination';
    if (stage === 'ui.item.session' || stage === 'ui.item.related-sessions') return 'readError.execution';
    if (stage === 'ui.item.operations') return 'readError.operations';
    return 'readError.section';
}
function errorText(error: unknown, label: (key: string) => string, stage: string): string {
    const value = error as {outcome?: string; remoteCode?: unknown; code?: unknown};
    const remoteCode = value?.remoteCode ?? value?.code;
    const unknown = value?.outcome === 'unknown';
    if (unknown && remoteCode === 'DECISION_CELL_CONNECTION_REFUSED')
        return `${label('errors.' + remoteCode)} (${remoteCode}) ${label('errors.WRITE_OUTCOME_UNKNOWN')}`;
    const code = unknown ? 'WRITE_OUTCOME_UNKNOWN' : remoteCode;
    if (code === 'REVISION_CONFLICT' || code === 'CURSOR_STALE') return label('conflict');
    if (error instanceof Error && error.message === label('unsaved')) return error.message;
    const safe = typeof code === 'string' && /^[A-Z_]{1,80}$/.test(code) ? code : 'KANBAN_OPERATION_FAILED';
    const translated = label('errors.' + safe);
    const details = safe === 'KANBAN_OPERATION_FAILED' ? failureDetails(error) : {};
    const diagnostic = details.errorName ? `\n${label('diagnostic')}: ${stage} · ${details.errorName}${details.source ? ' · ' + details.source : ''}` : '';
    return (translated !== 'kanban.errors.' + safe && translated !== 'errors.' + safe ? `${translated} (${safe})` : `${label('failed')}: ${safe}`) + diagnostic;
}

export async function mountKanban(container: HTMLElement, options: Omit<KanbanUIOptions, 'sidebar' | 'editor'>) {
    const sidebar = document.createElement('aside'), editor = document.createElement('main');
    container.classList.add('kanban-layout'); container.replaceChildren(sidebar, editor);
    const view = new KanbanWorkbench({...options, sidebar, editor}, container);
    await view.start();
    return view;
}
export {KanbanSuggestionPicker} from './suggestion-picker';
export {decisionListPath} from './decision-navigation';
export type {SuggestionField} from './suggestion-field';
export type {KanbanUIOptions, KanbanPresentation, KanbanReviewGuidance} from './ports';

export {boardSettingsCommand,boardSettingsFields} from './settings';

function decisionQueryKey(query:import('@nestos/kanban/contracts').KanbanDecisionQuery):string {
    return JSON.stringify([query.resource??null,query.cursor??null,query.sort??DEFAULT_DECISION_SORT,!!query.attentionOnly,!!query.archived,query.recurring??false,query.search??'',query.resources??[],query.states??[],!!query.includeArchived,[...query.sections??['page']].sort(),query.locale??null]);
}

async function readTaskSection<T>(section:KanbanTaskRead<T>|undefined):Promise<T> {
    if(!section||section.code)throw Object.assign(Error('Task snapshot section unavailable'),{code:section?.code??'TASK_SNAPSHOT_READ_FAILED'});
    return section.value as T;
}

export {LOOP_BOARD_PATH} from './loop-catalog';
