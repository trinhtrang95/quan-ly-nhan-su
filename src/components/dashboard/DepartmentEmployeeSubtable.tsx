import React from 'react';
import {
  formatKpiNumberVN,
  WorkHoursBreakdownRow,
} from '../../utils/departmentKpiLogic';

interface DepartmentEmployeeSubtableProps {
  dept: WorkHoursBreakdownRow;
}

export const DepartmentEmployeeSubtable: React.FC<DepartmentEmployeeSubtableProps> = ({
  dept,
}) => {
  return (
    <div className="rounded-lg border border-slate-200 bg-white overflow-hidden shadow-2xs">
      <div className="px-3 py-2 bg-slate-100/80 border-b border-slate-200 flex items-center justify-between gap-2">
        <span className="text-[11px] font-bold text-[#14539E]">
          Chi tiết nhân sự nhóm {dept.label} ({dept.employees.length} nhân sự)
        </span>
        <span className="text-[11px] text-slate-500">
          Tổng nhóm:{' '}
          <strong className="text-[#14539E] font-mono">
            {formatKpiNumberVN(dept.totalHours, 1)}h
          </strong>
        </span>
      </div>

      {dept.employees.length === 0 ? (
        <div className="py-5 text-center text-xs text-slate-400">
          Không có nhân sự phát sinh giờ làm việc trong nhóm này.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left border-collapse text-[11.5px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold whitespace-nowrap">
                <th className="py-2 px-3 w-24">Mã NV</th>
                <th className="py-2 px-3 min-w-[155px]">Họ tên</th>
                <th className="py-2 px-3 min-w-[120px]">Chức vụ</th>
                <th className="py-2 px-3 text-right w-28">Hành chính (h)</th>
                <th className="py-2 px-3 text-right w-40">
                  TC 150% (gốc / quy đổi)
                </th>
                <th className="py-2 px-3 text-right w-40">
                  TC 200% (gốc / quy đổi)
                </th>
                <th className="py-2 px-3 text-right w-28">Tổng quy đổi (h)</th>
                <th className="py-2 px-3 min-w-[170px]">
                  Chi tiết nghỉ / bù giờ
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {dept.employees.map((emp) => (
                <tr
                  key={emp.employeeId}
                  data-testid={`kpi-emp-row-${emp.employeeCode}`}
                  className="hover:bg-blue-50/30"
                >
                  <td className="py-2 px-3 font-mono font-semibold text-slate-700">
                    {emp.employeeCode}
                  </td>
                  <td className="py-2 px-3 font-semibold text-slate-900">
                    {emp.fullName}
                  </td>
                  <td className="py-2 px-3 text-slate-600">{emp.position}</td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-800">
                    {formatKpiNumberVN(emp.adminHours, 1)}h
                  </td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700">
                    {emp.ot150RawHours > 0 ? (
                      <span>
                        <span className="text-slate-500">
                          {formatKpiNumberVN(emp.ot150RawHours, 1)}h
                        </span>
                        {' / '}
                        <strong className="text-slate-900">
                          {formatKpiNumberVN(emp.ot150Hours, 1)}h
                        </strong>
                      </span>
                    ) : (
                      <span className="text-slate-400">0h / 0h</span>
                    )}
                  </td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700">
                    {emp.ot200RawHours > 0 ? (
                      <span>
                        <span className="text-slate-500">
                          {formatKpiNumberVN(emp.ot200RawHours, 1)}h
                        </span>
                        {' / '}
                        <strong className="text-rose-600">
                          {formatKpiNumberVN(emp.ot200Hours, 1)}h
                        </strong>
                      </span>
                    ) : (
                      <span className="text-slate-400">0h / 0h</span>
                    )}
                  </td>
                  <td className="py-2 px-3 text-right font-mono font-bold text-[#14539E] tabular-nums">
                    {formatKpiNumberVN(emp.totalHours, 1)}h
                  </td>
                  <td className="py-2 px-3 text-slate-600">
                    {emp.detailSummary ? (
                      <span className="text-[11px] font-medium text-amber-700 bg-amber-50 border border-amber-200/80 px-2 py-0.5 rounded-md inline-block">
                        {emp.detailSummary}
                      </span>
                    ) : (
                      <span className="text-[11px] text-slate-400">
                        Đủ công chuẩn
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
