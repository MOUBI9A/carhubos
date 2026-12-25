"use client";

import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Check, Play, Plus, RefreshCw } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Avatar } from '@/components/ui/Avatar';
import { Modal } from '@/components/ui/Modal';
import { Skeleton } from '@/components/ui/Skeleton';
import { useAuth } from '@/lib/contexts/AuthContext';
import { useToast } from '@/lib/contexts/ToastContext';
import { useDates } from '@/lib/useDates';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { cn } from '@/lib/utils';

type TaskStatus = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED';
type TaskPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';

interface Task {
  id: string;
  title: string;
  description?: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  dueDate?: string | null;
  createdAt: string;
  assignee?: { name: string } | null;
}

const COLUMNS: Array<{ status: TaskStatus; key: 'pending' | 'inProgress' | 'completed'; dot: string }> = [
  { status: 'PENDING', key: 'pending', dot: 'bg-warning' },
  { status: 'IN_PROGRESS', key: 'inProgress', dot: 'bg-info' },
  { status: 'COMPLETED', key: 'completed', dot: 'bg-success' },
];
const PRIORITIES: TaskPriority[] = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];
const PRIORITY_TONE: Record<TaskPriority, string> = {
  LOW: 'bg-surface-raised text-text-muted',
  MEDIUM: 'bg-surface-raised text-text-muted',
  HIGH: 'bg-warning/10 text-warning',
  URGENT: 'bg-danger/10 text-danger',
};
const inputCls =
  'w-full rounded-xl border border-border bg-background px-4 py-3 text-sm text-foreground outline-none transition-colors placeholder:text-text-faint focus:border-primary';

/** What the team has to do: to do, in progress, done. The same board for the owner and the agents. */
export function TaskBoard() {
  const t = useTranslations('agentTasks');
  const tx = useTx();
  const dates = useDates();
  const { can } = useAuth();
  const { showToast } = useToast();
  const mayChange = can('booking.manage');
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [adding, setAdding] = useState(false);
  const [saving, setSaving] = useState(false);
  const closeForm = useCallback(() => setAdding(false), []);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      setTasks((await api.get<Task[]>('/tasks')).data);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const move = async (task: Task, status: TaskStatus) => {
    const before = tasks;
    setTasks((all) => all && all.map((x) => (x.id === task.id ? { ...x, status } : x)));
    try {
      await api.patch(`/tasks/${task.id}/status`, { status });
      if (status === 'COMPLETED') showToast('success', 'Task done', task.title);
    } catch {
      setTasks(before);
      showToast('danger', 'Not saved', 'Please try again.');
    }
  };

  const add = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSaving(true);
    try {
      const { data } = await api.post<Task>('/tasks', {
        title: String(form.get('title') || '').trim(),
        description: String(form.get('description') || '').trim() || undefined,
        priority: String(form.get('priority') || 'MEDIUM'),
      });
      setTasks((all) => [data, ...(all ?? [])]);
      setAdding(false);
      showToast('success', 'Task added', data.title);
    } catch {
      showToast('danger', 'Not saved', 'Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const action = 'inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-medium transition-colors';

  return (
    <div className="space-y-6 pb-10 lg:space-y-8">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground md:text-3xl">{t('title')}</h1>
          <p className="mt-1 text-sm text-text-muted">{t('subtitle')}</p>
        </div>
        {mayChange && (
          <Button size="lg" onClick={() => setAdding(true)}>
            <Plus className="h-5 w-5" />
            {t('newTask')}
          </Button>
        )}
      </header>

      {failed ? (
        <Card className="flex flex-col items-center gap-4 p-10 text-center">
          <p className="font-medium text-foreground">{t('loadFailed')}</p>
          <Button variant="outline" onClick={load}><RefreshCw className="h-4 w-4" />{tx('Try again')}</Button>
        </Card>
      ) : !tasks ? (
        <div className="grid gap-6 md:grid-cols-3" aria-busy>
          {COLUMNS.map((c) => <Skeleton key={c.status} className="h-72 rounded-2xl" />)}
        </div>
      ) : (
        <div className="grid items-start gap-6 md:grid-cols-3">
          {COLUMNS.map((column) => {
            const list = tasks
              .filter((x) => x.status === column.status)
              .sort((a, b) => PRIORITIES.indexOf(b.priority) - PRIORITIES.indexOf(a.priority));
            return (
              <section key={column.status} aria-label={t(column.key)}>
                <h2 className="mb-3 flex items-center gap-2 text-base font-semibold text-foreground">
                  <span className={cn('h-2.5 w-2.5 rounded-full', column.dot)} aria-hidden />
                  {t(column.key)}
                  <span className="text-sm font-normal text-text-muted">{list.length}</span>
                </h2>
                <div className="space-y-3">
                  {list.map((task) => (
                    <Card key={task.id} className="p-4">
                      <div className="flex items-start justify-between gap-3">
                        <h3 className={cn('text-sm font-semibold text-foreground', task.status === 'COMPLETED' && 'text-text-muted line-through')}>
                          {task.title}
                        </h3>
                        <span className={cn('shrink-0 rounded-md px-2 py-0.5 text-xs font-medium', PRIORITY_TONE[task.priority])}>
                          {t(task.priority.toLowerCase() as 'low' | 'medium' | 'high' | 'urgent')}
                        </span>
                      </div>
                      {task.description && <p className="mt-1 text-sm text-text-muted">{task.description}</p>}
                      <div className="mt-3 flex items-center gap-2 text-xs text-text-muted">
                        {task.assignee?.name && (
                          <>
                            <Avatar name={task.assignee.name} size={22} />
                            <span dir="auto" className="truncate">{task.assignee.name}</span>
                          </>
                        )}
                        <span className="ms-auto shrink-0">
                          {task.dueDate ? `${tx('Before')} ${dates.short(task.dueDate)}` : dates.short(task.createdAt)}
                        </span>
                      </div>
                      {mayChange && (
                        <div className="mt-3 flex flex-wrap gap-2 border-t border-hairline pt-3">
                          {task.status === 'PENDING' && (
                            <button type="button" onClick={() => move(task, 'IN_PROGRESS')} className={cn(action, 'bg-surface-raised text-foreground hover:bg-primary/10 hover:text-primary')}>
                              <Play className="h-3.5 w-3.5 rtl:rotate-180" />
                              {tx('Start')}
                            </button>
                          )}
                          {task.status !== 'COMPLETED' ? (
                            <button type="button" onClick={() => move(task, 'COMPLETED')} className={cn(action, 'bg-success/10 text-success hover:bg-success/20')}>
                              <Check className="h-4 w-4" />
                              {tx('Done')}
                            </button>
                          ) : (
                            <button type="button" onClick={() => move(task, 'PENDING')} className={cn(action, 'text-text-muted hover:bg-surface-raised hover:text-foreground')}>
                              <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" />
                              {tx('Not done yet')}
                            </button>
                          )}
                        </div>
                      )}
                    </Card>
                  ))}
                  {!list.length && (
                    <p className="rounded-2xl border border-dashed border-border px-4 py-8 text-center text-sm text-text-muted">{t('noTasks')}</p>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}

      <Modal isOpen={adding} onClose={closeForm} title={t('newTask')} description={t('newTaskDescription')}>
        <form onSubmit={add} className="space-y-5">
          <label className="block space-y-1.5">
            <span className="text-sm font-medium text-foreground">{t('taskTitle')}</span>
            <input name="title" required maxLength={200} className={inputCls} placeholder={t('taskTitlePlaceholder')} />
          </label>
          <label className="block space-y-1.5">
            <span className="text-sm font-medium text-foreground">{t('details')}</span>
            <textarea name="description" className={cn(inputCls, 'min-h-24')} placeholder={t('detailsPlaceholder')} />
          </label>
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium text-foreground">{t('priority')}</legend>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {PRIORITIES.map((priority) => (
                <label key={priority} className="cursor-pointer">
                  <input type="radio" name="priority" value={priority} defaultChecked={priority === 'MEDIUM'} className="peer sr-only" />
                  <span className="block rounded-xl border border-border bg-background p-3 text-center text-sm font-medium text-text-muted transition-colors peer-checked:border-primary peer-checked:bg-primary/10 peer-checked:text-foreground peer-focus-visible:ring-2 peer-focus-visible:ring-primary">
                    {t(priority.toLowerCase() as 'low' | 'medium' | 'high' | 'urgent')}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <Button type="submit" isLoading={saving} className="w-full">{t('create')}</Button>
        </form>
      </Modal>
    </div>
  );
}
