// 404: a page that doesn't exist, with a way back. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { Link } from "react-router-dom";
import { Page } from "../components/Shell";
import "./landing.css";

export default function NotFound() {
  return (
    <Page>
      <section className="lost">
        <div className="wrap">
          <figure className="lost-card">
            <img className="float" src="/art/notfound.webp" alt="A 3D render of a copper-braided USB-C cable with nothing plugged in at either end" width={200} height={200} />
          </figure>
          <div className="lost-card">
            <h1 className="h-page">Nothing on this track.</h1>
            <p className="lede">This page doesn’t exist. The account, the costs and the recorded runs do.</p>
            <div className="hero-cta"><Link to="/" className="btn primary">Back to Orak</Link><Link to="/try" className="btn">Try an Orak</Link></div>
          </div>
        </div>
      </section>
    </Page>
  );
}
