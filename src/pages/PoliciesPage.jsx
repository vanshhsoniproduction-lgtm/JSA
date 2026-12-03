import React from 'react';
import '../styles/JsaPortal.css';

const POLICIES = {
  privacy: {
    title: 'Privacy Policy',
    updated: 'December 2027',
    sections: [
      {
        heading: '1. Information We Collect',
        body: 'When you register as an exhibitor, visitor, or sponsor for JSA Silver Show, we collect your name, mobile number, email address, company name, GSTIN, city, state, and payment transaction references.',
      },
      {
        heading: '2. How We Use Your Information',
        body: 'Your information is used strictly for stall booking, exhibitor verification, allotment communication, event entry passes, GST invoicing, and official event updates.',
      },
      {
        heading: '3. Payment Security',
        body: 'All online payments are processed securely via Razorpay. JSA Silver Show does not store your card, UPI, or banking credentials on its servers.',
      },
      {
        heading: '4. Data Protection & Contact',
        body: 'We do not sell or rent your personal or business data to third parties. For privacy queries, contact us through the Contact Desk on our website.',
      },
    ],
  },
  terms: {
    title: 'Terms & Conditions',
    updated: 'December 2027',
    sections: [
      {
        heading: '1. Event & Stall Booking',
        body: 'All stall bookings and exhibitor registrations for JSA Silver Show 2027 (BM Birla Auditorium, Jaipur) are subject to verification of valid GSTIN and organizer approval.',
      },
      {
        heading: '2. Stall Size & Upgrades',
        body: 'Exhibitors may upgrade (increase) their stall size subject to availability and payment of the applicable price difference. Stall size reductions are not permitted.',
      },
      {
        heading: '3. Stall Allotment',
        body: 'Final stall numbers, sections, and floor locations are allotted solely by the JSA Silver Show organizing committee and will be published on the Check Allotment portal once allotments open.',
      },
      {
        heading: '4. Code of Conduct',
        body: 'Exhibitors must comply with all venue, security, and exhibition guidelines. Sub-letting of allotted stalls without prior written permission is strictly prohibited.',
      },
    ],
  },
  refund: {
    title: 'Refund & Cancellation Policy',
    updated: 'December 2027',
    sections: [
      {
        heading: '1. Strict No-Refund Policy',
        body: 'All payments made toward exhibitor stall bookings, stall upgrades, sponsorship packages, or event registrations at JSA Silver Show are 100% non-refundable and non-transferable.',
      },
      {
        heading: '2. Cancellations',
        body: 'Once a booking is confirmed and payment is processed, no cancellation or refund requests will be entertained under any circumstances, including non-attendance or withdrawal.',
      },
      {
        heading: '3. Duplicate / Failed Transactions',
        body: 'In the rare event of a technical error resulting in a duplicate debit for the same order, the excess amount will be reconciled and refunded to the original payment method within 7–10 business days after verification.',
      },
    ],
  },
  shipping: {
    title: 'Shipping & Delivery Policy',
    updated: 'December 2027',
    sections: [
      {
        heading: '1. Digital & Event Service',
        body: 'JSA Silver Show is a B2B trade exhibition and event service. No physical goods are shipped or couriered.',
      },
      {
        heading: '2. Confirmation & Allotment Delivery',
        body: 'Booking confirmations, registration numbers (Reg No), and stall allotment details are delivered digitally via our online portal and/or registered email and mobile number.',
      },
      {
        heading: '3. On-Site Badges & Passes',
        body: 'Exhibitor badges and owner passes are issued on-site at the BM Birla Auditorium, Jaipur registration desk upon presenting your Reg No and valid ID.',
      },
    ],
  },
};

export default function PoliciesPage({ policyKey = 'terms', onSelectPolicy }) {
  const policy = POLICIES[policyKey] || POLICIES.terms;

  return (
    <div className="jsa-portal-wrap">
      <div className="jsa-card" style={{ maxWidth: 860, margin: '0 auto' }}>
        <div className="jsa-tabs">
          <button
            type="button"
            className={`jsa-tab-btn ${policyKey === 'terms' ? 'active' : ''}`}
            onClick={() => onSelectPolicy('terms')}
          >
            Terms & Conditions
          </button>
          <button
            type="button"
            className={`jsa-tab-btn ${policyKey === 'privacy' ? 'active' : ''}`}
            onClick={() => onSelectPolicy('privacy')}
          >
            Privacy Policy
          </button>
          <button
            type="button"
            className={`jsa-tab-btn ${policyKey === 'refund' ? 'active' : ''}`}
            onClick={() => onSelectPolicy('refund')}
          >
            Refund & Cancellation
          </button>
          <button
            type="button"
            className={`jsa-tab-btn ${policyKey === 'shipping' ? 'active' : ''}`}
            onClick={() => onSelectPolicy('shipping')}
          >
            Shipping & Delivery
          </button>
        </div>

        <h2 style={{ marginTop: 0 }}>{policy.title}</h2>
        <p style={{ color: '#64748b', fontSize: '0.9rem', marginBottom: 24 }}>
          Last updated: {policy.updated} • JSA Silver Show
        </p>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {policy.sections.map((sec) => (
            <div key={sec.heading}>
              <h3 style={{ margin: '0 0 6px', fontSize: '1.05rem', color: '#0f172a' }}>{sec.heading}</h3>
              <p style={{ margin: 0, color: '#475569', lineHeight: 1.65 }}>{sec.body}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
