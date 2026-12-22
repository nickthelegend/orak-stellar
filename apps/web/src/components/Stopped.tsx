// When a page breaks, or a part of the app can't be loaded because the connection went away: a sentence and a way on, never an empty
// screen. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { Component, type ReactNode } from "react";
import { Page } from "./Shell";
import "../pages/costs.css";

export class Stopped extends Component<{ at: string; children: ReactNode }, { broke: boolean }> {
  state = { broke: false };
  static getDerivedStateFromError = () => ({ broke: true });
  componentDidUpdate(was: { at: string }) {
    if (this.state.broke && was.at !== this.props.at) this.setState({ broke: false }); // another page may be fine
  }
  render() {
    if (!this.state.broke) return this.props.children;
    return (
      <Page>
        <section className="lost" role="alert">
          <img src="/art/notfound.webp" alt="" width={640} height={640} />
          <h1>This page stopped.</h1>
          <button type="button" className="btn primary big" onClick={() => location.reload()}>Load it again</button>
        </section>
      </Page>
    );
  }
}
