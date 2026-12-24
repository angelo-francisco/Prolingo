import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { OwlMascot } from './OwlMascot';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

function extractFriendlyMessage(error: Error): string {
  try {
    const parsed = JSON.parse(error.message) as { error?: string; operationType?: string; path?: string };
    if (parsed && typeof parsed.error === 'string') {
      if (parsed.error.toLowerCase().includes('permission')) {
        return 'Sem permissão para aceder aos teus dados. Verifica se iniciaste sessão com a tua conta Google.';
      }
      return parsed.error;
    }
  } catch {
    // Plain error string
  }
  return error.message || 'Ocorreu um erro inesperado na aplicação.';
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: extractFriendlyMessage(error),
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('ErrorBoundary caught error:', error, info);
  }

  handleReload = () => {
    window.location.assign('/');
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen bg-ground flex flex-col items-center justify-center px-6 py-10 text-center">
        <OwlMascot size="lg" className="mb-4" />
        <div className="w-12 h-12 rounded-2xl bg-error-soft text-error flex items-center justify-center mb-4">
          <AlertTriangle className="w-6 h-6" />
        </div>
        <h1 className="font-display font-bold text-2xl text-ink mb-2">
          Algo correu mal
        </h1>
        <p className="text-sm text-muted max-w-md mb-6 leading-relaxed">
          {this.state.message}
        </p>
        <button
          type="button"
          onClick={this.handleReload}
          className="inline-flex items-center gap-2 rounded-2xl bg-primary text-white font-display font-bold text-sm px-6 py-3 shadow-soft hover:opacity-90 transition-opacity cursor-pointer"
        >
          <RefreshCw className="w-4 h-4" />
          Recarregar página
        </button>
      </div>
    );
  }
}
