import React from "react";
import { ErrorState } from "./ui";

/**
 * Keeps an error while drawing one page on that page. Without it React Native
 * tears the whole app down in a published build: the phone is left on the
 * splash screen and answers nothing (All time did this when the backend stopped
 * sending a field an installed version still read).
 *
 * `resetKey` is the page being shown: another page, or a pull to refresh,
 * starts clean. "Retry" draws the same page again, reading its data anew.
 */
export default class PageBoundary extends React.Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidUpdate(prev) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) {
      this.setState({ error: null });
    }
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <ErrorState
        message={`This page ran into a problem: ${error?.message || error}`}
        hint="The rest of the app still works."
        onRetry={() => this.setState({ error: null })}
      />
    );
  }
}
