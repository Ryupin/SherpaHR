import {Component, inject, signal, computed} from '@angular/core';
import {CommonModule} from '@angular/common';
import {FormsModule} from '@angular/forms';
import { DatePipe } from '@angular/common';
import {Api} from './api';
import {
    Comment,
    Context,
    OverviewResponse,
    OverviewTask,
    ProjectAttentionLevel,
    Project,
    Task,
    TaskDetail,
    TaskStatus
} from './models';

@Component({
    selector: 'app-root',
    standalone: true,
    imports: [CommonModule, FormsModule, DatePipe],
    templateUrl: './app.html',
})
export class AppComponent {
    api = inject(Api);
    context = signal<Context | null>(null);
    projects = signal<Project[]>([]);
    project = signal<Project | null>(null);
    tasks = signal<Task[]>([]);
    detail = signal<TaskDetail | null>(null);
    loading = signal(false);
    saving = signal(false);
    error = signal('');
    notice = signal('');
    status = '';
    search = '';
    comment = '';
    creating = signal(false);
    draft = this.emptyDraft();
    private generation = 0;
    private detailGeneration = 0;
    readonly statuses: { value: TaskStatus; label: string }[] = [
        {value: 'open', label: 'Открыта'}, {value: 'in_progress', label: 'В работе'},
        {value: 'blocked', label: 'Заблокирована'}, {value: 'done', label: 'Готово'},
    ];

    overview = signal<OverviewResponse | null>(null);
    isManager = computed(
        () => this.overview()?.is_manager ?? false
    );
    overviewTasks = computed(
        () => this.overview()?.tasks ?? []
    );
    overdueCount = computed(
        () => this.overviewTasks().filter(task => task.is_overdue).length
    );
    blockedCount = computed(
        () => this.overviewTasks().filter(task => task.is_blocked).length
    );
    unassignedCount = computed(
        () => this.overviewTasks().filter(task => task.is_unassigned).length
    );

    readonly limits = {
        title: 200,
        description: 10000,
        comment: 2000,
    };

    private readonly graphemeSegmenter = new Intl.Segmenter('ru', {
        granularity: 'grapheme',
    });

    graphemeCount(value: string): number {
        return Array.from(this.graphemeSegmenter.segment(value)).length;
    }

    constructor() {
        void this.load();
    }

    async load(): Promise<void> {
        const generation = ++this.generation;
        this.loading.set(true);
        this.error.set('');
        this.closeDetail();
        try {
            const [context, projects] = await Promise.all([
                this.api.request<Context>('/context'), this.api.request<Project[]>('/projects'),
            ]);
            if (generation !== this.generation) return;
            this.context.set(context);
            this.projects.set(projects);

            const project = projects.find(p => p.id === this.project()?.id) ?? projects[0];
            if (project) await this.selectProject(project);
            await this.loadOverview();

        } catch (error) {
            if (generation === this.generation) this.fail(error);
        } finally {
            if (generation === this.generation) this.loading.set(false);
        }
    }

    switchUser(value: string): void {
        this.api.userId = Number(value);
        this.project.set(null);
        this.projects.set([]);
        this.tasks.set([]);
        this.context.set(null);
        this.overview.set(null);
        this.notice.set('');
        void this.load();
    }

    async selectProject(project: Project): Promise<void> {
        const generation = ++this.generation;
        this.loading.set(true);
        this.error.set('');
        this.notice.set('');
        this.project.set(project);
        this.tasks.set([]);
        this.status = '';
        this.search = '';
        this.closeDetail();
        try {
            const tasks = await this.api.request<Task[]>(`/projects/${project.id}/tasks`);
            if (generation === this.generation) this.tasks.set(tasks);
        } catch (error) {
            if (generation === this.generation) this.fail(error);
        } finally {
            if (generation === this.generation) this.loading.set(false);
        }
    }

    async loadOverview(): Promise<void> {
        const userId = this.api.userId;

        try {
            const overview = await this.api.request<OverviewResponse>('/overview');

            // Не применяем ответ от предыдущего демо-пользователя.
            if (userId === this.api.userId) {
                this.overview.set(overview);
            }
        } catch (error) {
            if (userId === this.api.userId) {
                this.fail(error);
            }
        }
    }

    filteredTasks(): Task[] {
        return this.tasks().filter(task => (!this.status || task.status === this.status)
            && task.title.toLocaleLowerCase('ru').includes(this.search.toLocaleLowerCase('ru')));
    }

    async openTask(task: Pick<Task, 'id'>): Promise<void> {
        const generation = ++this.detailGeneration;
        this.error.set('');
        this.creating.set(false);
        this.detail.set(null);
        try {
            const detail = await this.api.request<TaskDetail>(`/tasks/${task.id}`);
            if (generation !== this.detailGeneration) return;
            this.detail.set(detail);
            this.comment = '';
            this.draft = {
                title: detail.title, description: detail.description, status: detail.status,
                assignee_id: detail.assignee_id,
                due_at: detail.due_at ? detail.due_at.slice(0, 16) : '',
            };
        } catch (error) {
            if (generation === this.detailGeneration) this.fail(error);
        }
    }

    closeDetail(): void {
        ++this.detailGeneration;
        this.detail.set(null);
        this.creating.set(false);
        this.comment = '';
    }

    createTask(): void {
        this.closeDetail();
        this.draft = this.emptyDraft();
        this.creating.set(true);
    }

    async saveTask(): Promise<void> {
        const project = this.project();
        if (
            !project
            || this.saving()
            || !this.draft.title.trim()
            || this.graphemeCount(this.draft.title) > this.limits.title
            || this.graphemeCount(this.draft.description) > this.limits.description
        ) {
            return;
        }
        const userId = this.api.userId;
        const generation = this.detailGeneration;
        const existing = this.detail();
        this.saving.set(true);
        this.error.set('');
        try {
            const data = {
                ...this.draft,
                due_at: this.draft.due_at ? `${this.draft.due_at}:00Z` : null,
                ...(existing ? {version: existing.version} : {}),
            };
            const task = await this.api.request<Task>(existing ? `/tasks/${existing.id}` : `/projects/${project.id}/tasks`, existing ? 'PATCH' : 'POST', data);
            if (userId !== this.api.userId || this.project()?.id !== project.id) return;
            if (!existing) this.projects.update(list => list.map(p => p.id === project.id ? {
                ...p,
                task_count: p.task_count + 1
            } : p));
            this.tasks.update(list => existing ? list.map(t => t.id === task.id ? task : t) : [...list, task]);
            await this.loadOverview();
            if (generation === this.detailGeneration) {
                // Saving fields must not erase a comment the user has not sent yet.
                this.detail.set({...task, comments: existing?.comments ?? []});
                this.creating.set(false);
                this.draft = {
                    title: task.title, description: task.description, status: task.status,
                    assignee_id: task.assignee_id, due_at: task.due_at?.slice(0, 16) ?? '',
                };
                this.notice.set('Задача сохранена');
            }
        } catch (error) {
            if (generation === this.detailGeneration) this.fail(error);
        } finally {
            this.saving.set(false);
        }
    }

    async addComment(): Promise<void> {
        const task = this.detail();
        if (
            !task
            || this.saving()
            || !this.comment.trim()
            || this.graphemeCount(this.comment) > this.limits.comment
        ) {
            return;
        }
        const generation = this.detailGeneration;
        this.saving.set(true);
        this.error.set('');
        try {
            const comment = await this.api.request<Comment>(`/tasks/${task.id}/comments`, 'POST', {body: this.comment});
            if (generation !== this.detailGeneration) return;
            // Refresh only the discussion: fields may contain unsaved user edits.
            this.detail.update(current => current ? {...current, comments: [...current.comments, comment]} : current);
            this.comment = '';
            this.notice.set('Комментарий добавлен');
        } catch (error) {
            if (generation === this.detailGeneration) this.fail(error);
        } finally {
            this.saving.set(false);
        }
    }

    statusLabel(status: string): string {
        return this.statuses.find(s => s.value === status)?.label ?? status;
    }

    userName(id: number | null): string {
        return this.context()?.users.find(u => u.id === id)?.name ?? 'Не назначен';
    }

    private fail(error: unknown): void {
        this.error.set(error instanceof Error ? error.message : 'Не удалось выполнить запрос');
    }

    private emptyDraft(): {
        title: string;
        description: string;
        status: TaskStatus;
        assignee_id: number | null;
        due_at: string
    } {
        return {title: '', description: '', status: 'open', assignee_id: null, due_at: ''};
    }

    projectAttentionLevel(projectId: number): ProjectAttentionLevel | null {
        return this.overview()?.projects.find(
            item => item.project_id === projectId
        )?.attention_level ?? null;
    }

    async openOverviewTask(task: OverviewTask): Promise<void> {
        const project = this.projects().find(
            item => item.id === task.project_id
        );

        if (!project) return;

        await this.selectProject(project);

        if (this.project()?.id === project.id) {
            await this.openTask(task);
        }
    }
}
