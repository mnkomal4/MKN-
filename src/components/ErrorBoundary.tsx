import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
  details?: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    try {
      const parsed = JSON.parse(error.message);
      if (parsed && parsed.operationType) {
        return {
          hasError: true,
          message: `Database ${parsed.operationType} error: ${parsed.error}`,
          details: parsed.path ? `Path: ${parsed.path}` : undefined,
        };
      }
    } catch {
      // Not JSON
    }
    return {
      hasError: true,
      message: error.message || 'An unexpected application error occurred.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F8FAF7] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-[#E2E8E1] rounded-xl p-8 space-y-4">
            <div className="flex items-center gap-3 text-[#B91C1C]">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h1 className="text-xl font-bold text-[#112218]">Operation Interrupted</h1>
            </div>
            <p className="text-sm text-[#4A5D50] leading-relaxed">{this.state.message}</p>
            {this.state.details && (
              <p className="text-xs font-mono text-[#64748B] bg-[#F4F6F4] p-3 rounded-lg">
                {this.state.details}
              </p>
            )}
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#0B5D3B] text-white text-sm font-medium rounded-lg hover:bg-[#08472D] transition-colors cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              Reload Application
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
