import { buildOvertimeCsv } from '../../../../src/modules/overtime/helpers/overtime-csv';
import type { OvertimeWithCompany } from '../../../../src/modules/overtime/repositories/IOvertimeRepository';

const record = (company: string, hours: string, amount: number) =>
  ({
    company: { name: company },
    startTime: new Date('2026-12-05T11:00:00.000Z'),
    endTime: new Date('2026-12-05T13:30:00.000Z'),
    hoursWorked: hours,
    amount,
    description: null,
  }) as unknown as OvertimeWithCompany;

describe('buildOvertimeCsv', () => {
  it('writes the rows and the totals summary after a blank line', () => {
    const lines = buildOvertimeCsv([record('Acme', '2.50', 10000)], {
      month: 12,
      year: 2026,
    }).split('\r\n');

    expect(lines[0]).toBe('"Empresa";"Data";"Início";"Fim";"Horas";"Valor (R$)";"Descrição"');
    expect(lines[1]).toBe('"Acme";"05/12/2026";"08:00";"10:30";"2,50";"100,00";""');
    expect(lines[2]).toBe('');
    expect(lines).toContain('"Registros";"1"');
    expect(lines).toContain('"Total de horas";"2,50";"2h 30min"');
    expect(lines).toContain('"Valor total (R$)";"100,00"');
  });

  it('adds the per-company block only with more than one company', () => {
    const one = buildOvertimeCsv([record('Acme', '1.00', 100)], {});
    const two = buildOvertimeCsv([record('Acme', '1.00', 100), record('Beta', '2.00', 200)], {});

    expect(one).not.toContain('Por empresa');
    expect(two).toContain('"Por empresa";"Horas";"Valor (R$)"');
  });
});
