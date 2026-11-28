import type {KanbanClient, KanbanExternalReference, KanbanBoardSummary, KanbanItem} from '@nestos/kanban/contracts';
import type {ContentTitleBarParts} from '@nestos/ui-common';
export interface KanbanPresentation {
    typeIcons?: Partial<Record<'execution' | 'coordination' | 'decision' | 'log', string>>;
    settingsAvailable?:boolean;
    defaultDecisionModuleId?:string;
    resourceRole?(reference:KanbanExternalReference,references:KanbanExternalReference[]):string|undefined;
    resourceLabel?(reference:KanbanExternalReference,resources?:readonly import('@nestos/kanban/contracts').KanbanRecordResource[]):string|undefined;
    resourceOrder?(reference:KanbanExternalReference,references:readonly KanbanExternalReference[]):number;
    text(key: string, values?: Record<string, string | number>): string;
    icons: {search?: string; filter?: string; session?: string; refreshView: string; more: string; close: string; back?: string; copy?: string; link?: string; archive?: string; delete?: string; run?: string; pause?: string; resume?: string; fix?: string; edit?: string; clock?: string; skip?: string};
    statusIcons?: Partial<Record<import('@nestos/kanban/contracts').KanbanTaskProjection['phase'], string>>;
    log?(event: {operationId: string; stage: string; result: 'success' | 'failure'; code?: string; count?: number; errorName?: string; source?: string; durationMs: number}): void;
    referenceUrl?(path: string): string;
}
export interface KanbanReviewGuidance {title: string; paragraphs: string[]}
export interface KanbanUIOptions {
    initialDecision?:import('@nestos/kanban/contracts').KanbanPreparedDecision;
    initialTask?:import('@nestos/kanban/contracts').KanbanPreparedTask;
    includeTaskSidebar?():boolean;
    itemOperationsAvailable?(board: KanbanBoardSummary, item: KanbanItem): boolean;
    reviewGuidance?(board: KanbanBoardSummary, item: KanbanItem): KanbanReviewGuidance | undefined;
    service?: KanbanClient;
    openSettings?(boardId:string):Promise<void>;
    openVerificationSession?(title:string,instructions:string):Promise<void>;
    openTaskDiscussion?(boardId:string,item:KanbanItem,context:string):Promise<void>;
    openLoopCreation?(): Promise<void>;
    /** Omit when the host owns shared workspace navigation. */
    sidebar?: HTMLElement;
    editor: HTMLElement;
    presentation: KanbanPresentation;
    selected(path: string): void;
    openSession(id: string): Promise<void>;
    openSessionInteraction?(id:string,signal?:AbortSignal):Promise<void>;
    sessionUrl?(id: string): string;
    referenceLink?(reference: KanbanExternalReference, resources?:readonly import('@nestos/kanban/contracts').KanbanRecordResource[]): Promise<{href: string; label: string; sessionId?: string} | undefined>;
    activated?(): void;
    mountNavigation?(container: HTMLElement): () => void;
    mountWindowList?(container: HTMLElement): () => void;
    mountTitleBar?(container: HTMLElement, parts: ContentTitleBarParts): () => void;
    initialResource?: string;
    /** Read-only host projection for sibling navigation; commands retain server authorization. */
    catalogPrepared?(boards: import('@nestos/kanban/contracts').KanbanBoardSummary[]): void;
    getBoardSnapshot?(id: string): KanbanBoardSummary | undefined;
    navigate?(path: string): Promise<void>;
    changed?(): void;
    committed?(): void;
}
