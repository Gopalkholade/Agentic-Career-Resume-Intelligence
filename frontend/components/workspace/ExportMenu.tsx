'use client';

import { useState } from 'react';
import {
  ChevronDown,
  Code2,
  Copy,
  Download,
  FileDown,
  FileText,
  Lock,
  Printer,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dropdown,
  DropdownItem,
  DropdownLabel,
  DropdownSeparator,
} from '@/components/ui/dropdown';
import { useWorkspace } from '@/lib/store';
import {
  buildAcceptedMarkdown,
  buildLatex,
} from '@/lib/utils';
import {
  copyToClipboard,
  downloadDocx,
  downloadFinalPdf,
  downloadLatex,
  downloadMarkdown,
  printPreview,
} from '@/lib/export';

export function ExportMenu() {
  const { activeSession, notify, dispatch } = useWorkspace();
  const [busy, setBusy] = useState<string | null>(null);
  const unlocked = activeSession.phase === 'approved';

  async function run(key: string, action: () => Promise<void> | void) {
    if (!unlocked) {
      notify('warning', 'Approval required', 'Approve the reviewed output before exporting.');
      return;
    }
    setBusy(key);
    try {
      await action();
    } catch (error) {
      notify('error', 'Export failed', error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Dropdown
      align="end"
      panelClassName="w-72"
      trigger={({ toggle, open }) => (
        <Button
          variant={unlocked ? 'primary' : 'secondary'}
          size="sm"
          onClick={toggle}
          aria-expanded={open}
          aria-haspopup="menu"
          className="gap-1.5"
        >
          {unlocked ? <Download className="size-3.5" /> : <Lock className="size-3.5" />}
          <span className="hidden sm:inline">Export</span>
          <ChevronDown className="size-3 text-zinc-400" />
        </Button>
      )}
    >
      {({ close }) => (
        <>
          <DropdownLabel>{unlocked ? 'Approved output' : 'Locked until approval'}</DropdownLabel>
          <DropdownItem
            icon={<FileText className="size-3.5" />}
            label="Download PDF (ATS-safe)"
            hint={
              activeSession.isDemo
                ? 'Print the approved paper preview to PDF'
                : 'Calls /finalize and returns the server-rendered PDF'
            }
            disabled={!unlocked || busy === 'pdf'}
            onSelect={() => {
              close();
              void run('pdf', async () => {
                if (activeSession.isDemo) {
                  printPreview();
                  notify('info', 'Print dialog opened', 'Choose “Save as PDF” in the print dialog.');
                } else {
                  const artifactId = await downloadFinalPdf(activeSession);
                  if (artifactId) {
                    dispatch({ type: 'SET_ARTIFACT', sessionId: activeSession.id, artifactId });
                  }
                  notify('success', 'PDF downloaded', 'Server-rendered from the approved generation.');
                }
              });
            }}
          />
          <DropdownItem
            icon={<FileDown className="size-3.5" />}
            label="Download DOCX"
            hint="Built from the accepted paper preview"
            disabled={!unlocked || busy === 'docx'}
            onSelect={() => {
              close();
              void run('docx', async () => {
                await downloadDocx(activeSession);
                notify('success', 'DOCX downloaded', 'Includes the resume and cover letter.');
              });
            }}
          />
          <DropdownSeparator />
          <DropdownLabel>Developer formats</DropdownLabel>
          <DropdownItem
            icon={<FileText className="size-3.5" />}
            label="Download Markdown"
            disabled={!unlocked}
            onSelect={() => {
              close();
              void run('md', () => downloadMarkdown(activeSession));
            }}
          />
          <DropdownItem
            icon={<Code2 className="size-3.5" />}
            label="Download LaTeX"
            disabled={!unlocked}
            onSelect={() => {
              close();
              void run('tex', () => downloadLatex(activeSession));
            }}
          />
          <DropdownItem
            icon={<Copy className="size-3.5" />}
            label="Copy Markdown"
            disabled={!unlocked}
            onSelect={() => {
              close();
              void run('copy-md', async () => {
                await copyToClipboard(buildAcceptedMarkdown(activeSession));
                notify('success', 'Markdown copied', 'The accepted resume is on your clipboard.');
              });
            }}
          />
          <DropdownItem
            icon={<Copy className="size-3.5" />}
            label="Copy LaTeX"
            disabled={!unlocked}
            onSelect={() => {
              close();
              void run('copy-tex', async () => {
                await copyToClipboard(buildLatex(activeSession));
                notify('success', 'LaTeX copied', 'The accepted resume is on your clipboard.');
              });
            }}
          />
          <DropdownSeparator />
          <DropdownItem
            icon={<Printer className="size-3.5" />}
            label="Print preview"
            disabled={!unlocked}
            onSelect={() => {
              close();
              void run('print', () => printPreview());
            }}
          />
        </>
      )}
    </Dropdown>
  );
}
