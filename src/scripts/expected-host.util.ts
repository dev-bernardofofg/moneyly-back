import { EXPECT_HOST_FLAG } from './expected-host.constants';

export const readExpectedHost = (args: string[]): string => {
  const flag = args.find((arg) => arg.startsWith(EXPECT_HOST_FLAG));
  if (!flag) return '';
  return flag.slice(EXPECT_HOST_FLAG.length).trim().toLowerCase();
};

export const isHostFlag = (arg: string): boolean => arg.startsWith(EXPECT_HOST_FLAG);

// Trava de ambiente: --confirm só grava se o banco lido do ambiente for o que o operador
// declarou. Um arquivo de ambiente local apontando para produção deixa de apagar dado real.
export const assertExpectedHost = (databaseUrl: string, expectedHost: string): void => {
  if (!expectedHost) {
    throw new Error(
      `Com --confirm informe ${EXPECT_HOST_FLAG}<host> com o host da linha "Banco:" que você pretende alterar.`
    );
  }

  const { host, hostname } = new URL(databaseUrl);
  if (expectedHost !== host.toLowerCase() && expectedHost !== hostname.toLowerCase()) {
    throw new Error(`O banco do ambiente é ${host}, não ${expectedHost}. Nada foi alterado.`);
  }
};
