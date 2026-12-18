import React from "react";
import { CircleAlert } from "lucide-react";
import "./error-boundary.css";

/**
 * App-level error boundary. Catches render-time exceptions from any descendant,
 * shows a user-friendly fallback, and lets the user try to recover by reloading.
 *
 * Note: this only catches errors thrown during render / lifecycle methods.
 * Async errors (e.g., from fetch) need to be handled in their own .catch().
 */
class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, info) {
    if (import.meta.env.DEV) {
      console.error("Uncaught error:", error, info);
    }
  }

  handleReload = () => {
    window.location.reload();
  };

  handleRetry = () => {
    this.setState({ hasError: false, error: null });
  };

  componentDidUpdate(previous, state) {
    // Only retry a failed view. Healthy map and chart state survives navigation.
    if (state.hasError && this.state.hasError && previous.resetKey !== this.props.resetKey) {
      this.handleRetry();
    }
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    const { compact, label = "this section" } = this.props;
    const Heading = compact ? "h2" : "h1";
    return (
      <div role="alert" className={compact ? "app-error app-error-compact" : "app-error"}>
        <section>
          <CircleAlert size={22} aria-hidden="true" />
          <Heading>{compact ? `Couldn’t load ${label}` : "Something went wrong"}</Heading>
          <p>
            {compact
              ? "Try again or switch views."
              : "Try again. If the problem continues, reload the page."}
          </p>
          <div>
            <button type="button" onClick={this.handleRetry}>
              Try again
            </button>
            <button type="button" onClick={this.handleReload}>
              Reload page
            </button>
          </div>
        </section>
      </div>
    );
  }
}

export default ErrorBoundary;
