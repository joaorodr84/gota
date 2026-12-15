// An invented guide, laid out at the positions the format spec gives.
import { page } from './helpers.js';

export const guidePages = ({ number = '0000000000000000001', validUntil = '2031-01-16', pages = 1 } = {}) => [
  page(
    [45, [407, `*${number}*`]],
    [52, [240, 'Guia de tratamento da prescrição n.º:']],
    [73, [513, 'Data: 2030-01-15']],
    [99, [20, 'Guia de Tratamento para o Utente']],
    [135, [20, 'Utente: Maria Exemplo']],
    [150, [328, 'Local de Prescrição:'], [406, 'Unidade Inventada']],
    [160, [20, 'Código de Acesso e Dispensa:'], [213, 'Código de Opção:'], [278, '*0000*'], [328, 'Prescritor:'], [406, 'Dr. Exemplo']],
    [161, [132, '*000000*']],
    [170, [328, 'Telefone:']],
    [184, [441, 'Validade da']],
    [187, [25, 'DCI / Nome, dosagem, forma farmacêutica, embalagem, posologia'], [406, 'Quant.'], [514, 'Encargos*']],
    [191, [441, 'prescrição']],
    [203, [40, 'Exemplamina [Marca Inventada], 20 mg, Comprimido, Blister - 28 unidade(s)'], [487, 'Esta prescrição']],
    [205, [25, '1'], [413, '2'], [437, validUntil]],
    [213, [487, 'custa-lhe, no máximo']],
    [223, [40, '1 comprimido, diário, duração prolongada'], [487, '€ 3.20']],
    [265, [40, 'Inventazol [Marca Falsa], 150 mg, Comprimido de libertação']],
    [267, [25, '2'], [413, '6'], [437, validUntil]],
    [274, [40, 'modificada, Frasco - 30 unidade(s)']],
    [285, [40, '1.5 comprimidos, diário']],
    [634, [20, '*Os preços são válidos à data da prescrição.']],
    [820, [529, `Pág. 1 de ${pages}`]],
    [830, [10, 'Processado por computador - Prescrição Eletrónica Médica, v2.4.0 - SPMS, EPE.']],
  ),
];
