import React from 'react';
import { NavLink, Navigate, Route, Routes } from 'react-router-dom';

function PayslipsTab() {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-6">
      <h2 className="text-sm font-bold text-slate-800">Payslips</h2>
      <p className="text-xs text-slate-500 mt-1">Monthly payslips will appear here.</p>
    </div>
  );
}

function PayrollTab() {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-6">
      <h2 className="text-sm font-bold text-slate-800">Payroll</h2>
      <p className="text-xs text-slate-500 mt-1">Salary structure and payroll summary will appear here.</p>
    </div>
  );
}
function SummaryTab(){
    return(
        <div className="bg-white rounded-2xl border border-slate-200 p-6">
      <h2 className="text-sm font-bold text-slate-800">Summary</h2>
      <p className="text-xs text-slate-500 mt-1">Salary structure,Payslips and payroll summary will appear here.</p>
    </div>
    );
}

export default function FinancesPage() {
  const tabClass = ({ isActive }) =>
    `px-4 py-2 rounded-lg text-xs font-semibold transition ${
      isActive
        ? 'bg-indigo-600 text-white'
        : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
    }`;

  return (
    <div className="space-y-6">
      {/* Sub-tabs Navigation */}
      <div className="flex gap-2 border-b border-slate-200 pb-3">
        <NavLink to="/finances/payslips" className={tabClass}>
          Payslips
        </NavLink>
        <NavLink to="/finances/payroll" className={tabClass}>
          Payroll
        </NavLink>
        <NavLink to="/finances/summary" className={tabClass}>
        Summary
        </NavLink>
      </div>

      {/* Nested Sub-tab Routes */}
      <Routes>
        <Route index element={<Navigate to="payslips" replace />} />
        <Route path="payslips" element={<PayslipsTab />} />
        <Route path="payroll" element={<PayrollTab />} />
        <Route path="summary" element={<SummaryTab/>}/>
        <Route path="*" element={<Navigate to="payslips" replace />} />
      </Routes>
    </div>
  );
}