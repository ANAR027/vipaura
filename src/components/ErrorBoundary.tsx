import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    let message = 'Gözlənilməz xəta baş verdi.';
    try {
      const parsed = JSON.parse(error.message);
      if (parsed?.error) {
        if (String(parsed.error).includes('Quota exceeded')) {
          message = 'Gündəlik verilənlər bazası limiti dolub. Sabah yenidən cəhd edin.';
        } else if (String(parsed.error).includes('Missing or insufficient permissions')) {
          message = 'Bu əməliyyat üçün icazəniz yoxdur və ya sessiya yenilənməlidir.';
        } else {
          message = String(parsed.error);
        }
      }
    } catch {
      if (error.message) message = error.message;
    }
    return { hasError: true, message };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-zinc-50 dark:bg-zinc-950 p-6">
          <div className="max-w-md w-full rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-8 text-center">
            <h1 className="font-display text-2xl font-bold text-zinc-900 dark:text-zinc-50 mb-3">
              VipAura
            </h1>
            <p className="text-sm text-zinc-600 dark:text-zinc-400 mb-6">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 rounded-xl bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700 transition-colors cursor-pointer"
            >
              Səhifəni yenilə
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
