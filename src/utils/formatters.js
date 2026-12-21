// A API envia datas sem horário como "AAAA-MM-DDT00:00:00.000Z". Interpretar esse valor
// em UTC mostraria o dia anterior no Brasil, então usamos só ano, mês e dia.
const paraDataLocal = (valor) => {
  if (!valor) return null;
  const partes = typeof valor === 'string' && /^(\d{4})-(\d{2})-(\d{2})/.exec(valor);
  if (!partes) return new Date(valor);
  const [, ano, mes, dia] = partes.map(Number);
  return new Date(ano, mes - 1, dia);
};

const formatarData = (dataString) => {
  if (!dataString) return '';
  // Opções para o formato: "24 de nov de 2025"
  const options = {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  };
  // O formato pt-BR pode incluir um ponto na abreviação do mês (ex: "nov."), então o removemos.
  return new Intl.DateTimeFormat('pt-BR', options)
    .format(paraDataLocal(dataString))
    .replace('.', '');
};

const formatarHorario = (horarioString) => {
  if (!horarioString) return '';
  return horarioString.substring(0, 5); // Retorna apenas HH:MM
};

export { formatarData, formatarHorario, paraDataLocal };
