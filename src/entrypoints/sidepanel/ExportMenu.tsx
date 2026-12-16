import { useState } from 'react';
import {
  Braces,
  ChevronDown,
  Download,
  ExternalLink,
  FileCode2,
  FileText,
  Film,
  Bug,
  Share,
} from 'lucide-react';
import { send } from '@/shared/messages';
import type { RunRecord } from '@/shared/run';
import { Button, Menu } from '@/ui/components';
import { toast } from '@/ui/hooks/useToast';
import { copyIssue, copyMarkdown, downloadVideo, exportRun } from '@/ui/lib/exports';

export function ExportMenu({ run, className }: { run: RunRecord; className?: string }) {
  const [open, setOpen] = useState(false);
  const wrap = (fn: () => Promise<unknown>, ok?: string) => () =>
    void fn().then(
      () => ok && toast({ tone: 'pass', title: ok }),
      (e: Error) => toast({ tone: 'fail', title: 'Export failed', body: e.message }),
    );
  return (
    <div className={`relative ${className ?? ''}`}>
      <Button
        variant="secondary"
        icon={<Share className="size-3.5" />}
        onClick={() => setOpen(!open)}
        aria-haspopup="menu"
        aria-expanded={open}
        className="w-full"
      >
        Export <ChevronDown className="size-3.5 opacity-60" />
      </Button>
      <Menu
        open={open}
        onClose={() => setOpen(false)}
        items={[
          {
            label: 'Open full report',
            icon: <ExternalLink className="size-3.5" />,
            onSelect: () => void send('ui:openReport', { runId: run.id }),
          },
          {
            label: 'Copy as GitHub issue',
            icon: <Bug className="size-3.5" />,
            onSelect: wrap(() => copyIssue(run), 'Issue copied — paste it into GitHub'),
          },
          {
            label: 'Copy Markdown',
            icon: <FileText className="size-3.5" />,
            onSelect: wrap(() => copyMarkdown(run), 'Markdown copied'),
          },
          {
            label: 'Download HTML',
            icon: <FileCode2 className="size-3.5" />,
            hint: '.html',
            onSelect: wrap(() => exportRun(run, 'html')),
          },
          {
            label: 'Download Markdown',
            icon: <Download className="size-3.5" />,
            hint: '.md',
            onSelect: wrap(() => exportRun(run, 'md')),
          },
          {
            label: 'Download JSON',
            icon: <Braces className="size-3.5" />,
            hint: '.json',
            onSelect: wrap(() => exportRun(run, 'json')),
          },
          ...(run.video
            ? [
                {
                  label: 'Download video',
                  icon: <Film className="size-3.5" />,
                  hint: '.webm',
                  onSelect: wrap(() => downloadVideo(run)),
                },
              ]
            : []),
        ]}
      />
    </div>
  );
}
