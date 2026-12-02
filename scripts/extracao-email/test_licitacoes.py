"""Leitura dos avisos de abertura de licitação."""

import unittest

import licitacoes as l

PREGAO = "pregao@camarasantos.sp.gov.br"
BODY = ("Segue o edital. Link: https://www.camarasantos.sp.gov.br/pe-23-2025-proc-1419-2025\n"
        "A sessão pública está agendada para o dia *29**/05/2026 às 10h30*, e as propostas poderão ser cadastradas "
        "até às 08h30 do mesmo dia.")


class NoticeTest(unittest.TestCase):
    def test_opening_notice(self):
        r = l.analyse("Pregão Eletrônico nº 23/2025 (TV POR ASSINATURA)", l.CAIXA, BODY)
        self.assertEqual((r["grupo"], r["tipo"], r["numero"], r["processo"], r["sessao"], r["hora"], r["objeto"]),
                         ("aviso de abertura", "Pregão", "23/2025", "1419/2025", "2026-05-29", "10h30",
                          "TV POR ASSINATURA"))

    def test_older_wording_and_broken_accents(self):
        r = l.analyse("Concorrï¿½ncia nº 03/2023 (REFORMA)", PREGAO,
                      "A sessï¿½o pï¿½blica ocorrerï¿½ dia 05/09/2023 ï¿½s 10h; as propostas")
        self.assertEqual((r["tipo"], r["numero"], r["sessao"], r["hora"]), ("Concorrência", "3/2023", "2023-09-05", "10h00"))

    def test_groups(self):
        subject = "Dispensa Eletrônica nº 02/2024 (LUMINÁRIAS)"
        self.assertEqual(l.analyse("Fwd: " + subject, l.CAIXA, BODY)["grupo"], "aviso de abertura reencaminhado")
        self.assertEqual(l.analyse("Re: " + subject, "a@x.test", "Ok.\nEm 2 de maio, escreveu:\n> " + BODY)["grupo"],
                         "resposta de empresa que cita o aviso")
        self.assertEqual(l.analyse(subject, PREGAO, "A sessão foi adiada. Nova data: a sessão pública está agendada "
                                   "para o dia 10/06/2026 às 9h")["grupo"], "alteração de data, suspensão ou retificação")

    def test_announcement_number_in_the_text_wins_and_missing_date_is_kept(self):
        body = ("Com o intuito de divulgar o procedimento licitatório, encaminho o edital do Pregão Eletrônico nº 49/2023. "
                "A sessão pública ocorrerá dia 13/13/2023 às 10h30.")
        r = l.analyse("Pregão Eletrônico nº 49/2024 (MATERIAL GRÁFICO)", PREGAO, body)
        self.assertEqual((r["numero"], r["sessao"], r["grupo"]), ("49/2023", "", "aviso de abertura"))

    def test_correction_two_digit_year_link_and_support_ticket(self):
        fix = l.analyse("Re: Pregão Eletrônico nº 01/2024 (KIT)", PREGAO,
                        "Retifico a data do certame, será em 06/05/2024.\nEm 19 de abr, escreveu:\n> " + BODY)
        self.assertEqual((fix["grupo"], fix["sessao"]), ("alteração de data, suspensão ou retificação", "2024-05-06"))
        self.assertEqual(l.opening("A sessão pública ocorrerá dia 09/12/22 às 10h30;")[:2], ("2022-12-09", "10h30"))
        self.assertEqual(l.opening("A sessão pública ocorrerá dia 29/08/202x às 10h;")[0], "")
        self.assertEqual(l.process_number("", "https://x.br/conc-01-2025-10409-2024"), "10409/2024")
        self.assertIsNone(l.analyse("Ticket considerado resolvido: ERRO - Pregão 10/2021", PREGAO, BODY))

    def test_latest_correction_wins_and_first_notice_date_is_kept(self):
        base = {"tipo": "Pregão", "numero": "23/2025", "objeto": "", "processo": "1/2025", "hora": "", "trecho": "",
                "gmail": "a", "assunto": "", "id": 1, "de": PREGAO}
        fix = "alteração de data, suspensão ou retificação"
        row = l.per_bidding([dict(base, grupo="aviso de abertura", data="2025-09-25T10:00:00", sessao="2025-09-10"),
                             dict(base, grupo=fix, data="2025-09-25T11:00:00", sessao="2025-10-10"),
                             dict(base, grupo=fix, data="2026-05-15T10:00:00", sessao="2026-05-29")])[0]
        self.assertEqual((row["sessao"], row["primeiro_aviso"][:10], row["conferir"]), ("2026-05-29", "2025-09-25", ""))

    def test_a_new_notice_months_later_replaces_the_date_and_old_forwards_do_not(self):
        base = {"tipo": "Pregão", "numero": "6/2025", "objeto": "", "processo": "1/2025", "hora": "", "trecho": "",
                "gmail": "a", "assunto": "", "id": 1, "de": PREGAO, "grupo": "aviso de abertura"}
        row = l.per_bidding([dict(base, data="2025-04-14T10:00:00", sessao="2025-05-06"),
                             dict(base, data="2026-02-03T10:00:00", sessao="2026-02-13"),
                             dict(base, data="2026-02-05T10:00:00", sessao="2025-05-06", de=l.CAIXA,
                                  grupo="aviso de abertura reencaminhado")])[0]
        self.assertEqual(row["sessao"], "2026-02-13")
        self.assertIsNone(l.lookup({("Dispensa", "2/2026"): ("", "9747/2025")},
                                   {"tipo": "Dispensa Eletrônica", "numero": "2/2026", "processo": "10147/2025"}))

    def test_comparison_with_the_portal(self):
        portal = l.official([{"numeroCompra": "01", "anoCompra": 2024, "modalidadeNome": "Pregão - Eletrônico",
                              "processo": "01374/2023", "dataEncerramentoProposta": "2024-05-06T09:00:00"}])
        found = portal[("Pregão - Eletrônico", "1/2024")]
        self.assertEqual(l.agreement({"sessao": "2024-05-06", "processo": "1374/2023"}, found), "confere")
        self.assertEqual(l.agreement({"sessao": "2024-05-07", "processo": "1/2023"}, found),
                         "data difere; processo difere")

    def test_other_emails_are_not_notices(self):
        self.assertIsNone(l.analyse("Solicitação de Orçamento - Processo 5/2024", l.CAIXA, "Segue o pedido."))
        self.assertIsNone(l.analyse("9º Congresso de Licitação", l.CAIXA, "será realizado nos dias 15/05/2025"))
        self.assertIsNone(l.analyse("Pregão Eletrônico nº 1/2024", "a@x.test", "Temos interesse."))

    def test_one_line_per_bidding(self):
        base = {"tipo": "Pregão", "numero": "1/2024", "objeto": "", "processo": "5/2024", "hora": "10h00", "trecho": "",
                "gmail": "a", "assunto": "", "id": 1, "de": PREGAO}
        notices = [dict(base, grupo="aviso de abertura", data="2024-01-02", sessao="2024-01-20"),
                   dict(base, grupo="alteração de data, suspensão ou retificação", data="2024-01-10", sessao="2024-02-01"),
                   dict(base, grupo="resposta de empresa que cita o aviso", data="2024-01-03", sessao="2024-01-20",
                        de="a@x.test")]
        row = l.per_bidding(notices)[0]
        self.assertEqual(row["conferir"], "")
        early = [dict(base, grupo="aviso de abertura", data="2024-04-19", sessao="2023-05-06")]
        self.assertIn("anterior ao envio", l.per_bidding(early)[0]["conferir"])
        self.assertEqual((row["sessao"], row["outras_datas"], row["avisos"], row["alteracoes"], row["emails"]),
                         ("2024-02-01", ["2024-01-20"], 1, 1, 2))


if __name__ == "__main__":
    unittest.main()
