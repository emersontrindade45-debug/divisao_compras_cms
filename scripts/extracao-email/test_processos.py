"""Leitura dos números de processo e contagem por processo."""

import unittest

import processos as p


class CitationTest(unittest.TestCase):
    def test_labelled_forms(self):
        for text, expected in (
            ("Solicitação de Orçamento - Processo 1829/2024", "1829/2024"),
            ("PROC. 0773/2021", "773/2021"),
            ("Proc. nº 1.829/2024", "1829/2024"),
            ("PROCESSO Nº. 01472/2022", "1472/2022"),
            ("PROCESSO: 338-2018", "338/2018"),
            ("processo administrativo n° 12 / 2025", "12/2025"),
            ("COTAÇÃO_90_2018 - licenças", "90/2018"),
            ("Aquisição de Bens nï¿½ 4400/2024 - volume 1", "4400/2024"),
            ("Geral nº 14/2023", "14/2023"),
            ("proc 201/25", "201/2025"),
            ("Re: Proc 1374 2023 - ETP", "1374/2023"),
            ("URGENTE - Proc. 13137-24 - esclarecimentos", "13137/2024"),
            ("Vistoria Proc 10902023", "1090/2023"),
        ):
            self.assertEqual(p.citations(text)[0], [expected], text)

    def test_laws_contracts_dates_and_cnpj_are_not_processes(self):
        text = ("Lei nº 14.133/2021, IN 65/2021, Decreto 11/2023, Contrato nº 5/2022, Pregão Eletrônico nº 9/2024, "
                "Ofício 33/2024, data 10/05/2024, competência 05/2024, CNPJ 12.345.678/0001-95, mês 05/2024")
        labelled, bare, without = p.citations(text)
        self.assertEqual((labelled, bare, without), ([], [], []))

    def test_bare_and_without_year_are_kept_apart(self):
        labelled, bare, without = p.citations("Referente ao 554/2023. Sobre o processo 1227, aguardo.")
        self.assertEqual((labelled, bare, without), ([], ["554/2023"], ["1227"]))

    def test_number_without_year_in_a_subject(self):
        self.assertEqual(p.citations("Proc. 6863 - Manutenção | Entrega: 07/10/2026"), ([], [], ["6863"]))
        self.assertEqual(p.citations("Proc. 051 - Hospedagem")[2], ["51"])
        self.assertEqual(p.citations("Lei 14.133/2021 e 14133/2021"), ([], [], []))

    def test_lists_of_norms_are_not_processes_and_reply_to_a_quote_is(self):
        for text in ("Comunicados nºs 3 e 4/2024 do Tribunal", "Atos da Mesa 12, 13 e 14/2024", "IN 73/2020 e 65/2021"):
            self.assertEqual(p.citations(text)[:2], ([], []), text)
        self.assertEqual(p.reply_quote("RES: RES: COTAÇÃO - PAPEL VERGÊ - 1183/2018"), ["1183/2018"])
        self.assertEqual(p.reply_quote("Promoção: cotação 12/2024"), [])

    def test_remittance_lists_the_process_even_with_broken_accents(self):
        body = "Remessa 505171\nProcessos encaminhados:\n\nAquisi\u00ef\u00bf\u00bdo de Bens n\u00ef\u00bf\u00bd 4400/2024 - volume 1\n\nCâmara Municipal"
        self.assertEqual(p.read_places("Recebimento de Processos - Remessa 505171", body)["remessa"], ["4400/2024"])
        self.assertEqual(p.read_places("Re: outro assunto", body)["remessa"], [])

    def test_quoted_history_is_separated(self):
        own, quoted = p.split_quoted("Segue.\nEm 2 de maio, fulano escreveu:\n> processo 1/2024")
        self.assertEqual(own.strip(), "Segue.")
        self.assertIn("processo 1/2024", quoted)


def places(subject="", body="", quoted=""):
    record = p.read_places(subject, body)
    labelled, bare, without = p.citations(quoted)
    record["trecho citado"] = {"rotulo": labelled, "solta": bare, "sem_ano": without}
    return record


def message(number, sender, tipo="outra resposta", pdfs=0, to=("compras@camarasantos.sp.gov.br",)):
    return {"id": number, "date": f"2024-01-{number:02d}", "from": sender, "recipients": list(to), "subject": "",
            "tipo": tipo, "pdfs": pdfs, "gmail_msg_id": "a", "trecho": ""}


class ReportTest(unittest.TestCase):
    def test_counts_per_process_and_every_email_is_accounted_for(self):
        messages = [
            message(1, p.CAIXA, "pedido de orçamento", to=("a@x.test", "b@y.test")),
            message(2, "a@x.test", "orçamento recebido", pdfs=1),
            message(3, "b@y.test", "recusa"),
            message(4, "b@y.test", "outra resposta"),
            message(5, "spam@z.test"),
            message(6, "a@x.test"),
        ]
        found = {
            1: places("Processo 10/2024"),
            2: places("Re: Processo 10/2024"),
            3: places("", "Não atendemos o processo 10."),
            4: places("", "sobre o 10/2024, qual a medida?"),
            5: places("Processo 999/2024 do nosso sistema"),
            6: places("Olá"),
        }
        answers = {2: {"categoria": "proposta ou orçamento"}, 3: {"categoria": "recusa"}, 4: {"categoria": "dúvida"}}
        rows, without, outside = p.build(messages, found, answers)
        self.assertEqual(outside, {"999/2024"})
        self.assertEqual({r["como"] for r in rows}, {"número completo", "ano deduzido"})
        self.assertEqual(sorted(r["id"] for r in without), [5, 6])
        self.assertEqual(len({r["id"] for r in rows}) + len(without), len(messages))
        row = p.per_process(rows)[0]
        self.assertEqual((row["conferir"], row["entradas por remessa"]), ("", 0))
        self.assertEqual((row["processo"], row["e-mails"], row["enviados pela Divisão"], row["recebidos"]),
                         ("10/2024", 4, 1, 3))
        self.assertEqual((row["orçamento: confirmado"], row["orçamento confirmado com PDF"]), (1, 1))
        self.assertEqual((row["negativa: confirmado"], row["dúvida: confirmado"], row["dúvida: revisar"]), (1, 0, 1))
        self.assertEqual(row["endereços externos que receberam"], 2)

    def test_chronology_goes_from_arrival_to_request_to_quotes(self):
        messages = [
            message(1, "sistema@backsite.com.br"),
            message(2, p.CAIXA, "pedido de orçamento", to=("a@x.test",)),
            message(3, "a@x.test", "orçamento recebido", pdfs=1),
            message(4, "b@y.test", "orçamento recebido", pdfs=1),
            message(5, "sistema@backsite.com.br"),
            message(6, "c@z.test", "orçamento recebido", pdfs=1),
        ]
        subject = "Re: Processo 10/2024"
        found = {m["id"]: places(subject) for m in messages}
        found[1] = found[5] = places("Recebimento de Processos - Remessa 1", "Processos encaminhados:\nGeral nº 10/2024")
        answers = {i: {"categoria": "proposta ou orçamento"} for i in (3, 4, 6)}
        rows, _, _ = p.build(messages, found, answers)
        table = p.per_process(rows)
        row = table[0]
        self.assertEqual(row["cronologia"], "remessa > pedido > orçamento")
        self.assertEqual((row["entradas por remessa"], row["fornecedores com orçamento"]), (2, 3))
        self.assertEqual((row["dias: chegada até o pedido"], row["dias: pedido até o 1º orçamento"],
                          row["dias: pedido até o 3º fornecedor"]), (1.0, 1.0, 4.0))
        line = p.timeline(rows, table)
        self.assertEqual([r["entrada"] for r in line], [1, 1, 1, 1, 2, 2])
        self.assertEqual([r["etapa"] for r in line][:3],
                         ["CHEGOU na Divisão (remessa)", "pedido de orçamento enviado", "orçamento recebido"])

    def test_processes_are_ordered_by_arrival(self):
        messages = [message(1, "s@backsite.com.br"), message(2, "s@backsite.com.br"), message(3, p.CAIXA)]
        found = {1: places("Recebimento de Processos", "Processos encaminhados:\nGeral nº 20/2024"),
                 2: places("Recebimento de Processos", "Processos encaminhados:\nGeral nº 10/2024"),
                 3: places("Processo 5/2024")}
        rows, _, _ = p.build(messages, found, {})
        self.assertEqual([t["processo"] for t in p.per_process(rows)], ["20/2024", "10/2024", "5/2024"])

    def test_division_subject_without_year_creates_a_flagged_process(self):
        messages = [message(1, p.CAIXA, to=("a@x.test",)), message(2, "a@x.test")]
        found = {1: places("Proc. 6863 - Manutenção"), 2: places("Re: Proc. 6863 - Manutenção")}
        rows, without, _ = p.build(messages, found, {})
        self.assertEqual([(r["processo"], r["como"]) for r in rows], [("6863/2024", "ano assumido")] * 2)
        self.assertEqual(without, [])

    def test_bare_number_in_a_division_subject_is_a_process(self):
        messages = [message(1, p.CAIXA, to=("a@x.test",))]
        rows, _, _ = p.build(messages, {1: places("COTAÇÃO DIVISÓRIA - 1334/2018")}, {})
        self.assertEqual([r["processo"] for r in rows], ["1334/2018"])
        self.assertEqual(p.per_process(rows)[0]["conferir"], "só o número, sem a palavra processo")

    def test_subject_number_wins_over_other_numbers_in_the_body(self):
        found = places("Processo 10/2024", "ver também o processo 11/2024")
        self.assertEqual(p.cited(found, {"10/2024", "11/2024"}, "2024-02-01")[:2], (["10/2024"], "assunto"))

    def test_old_process_reopened_follows_the_remittance_year(self):
        messages = [message(1, "s@backsite.com.br"), message(2, p.CAIXA)]
        found = {1: places("Recebimento de Processos", "Processos encaminhados:\nGeral nº 908/2020"),
                 2: places("Proc. 908 - Limpeza")}
        rows, _, _ = p.build(messages, found, {})
        self.assertEqual([r["processo"] for r in rows], ["908/2020", "908/2020"])
        self.assertEqual(p.near({"908/2020", "908/2024"}, "908", 2024), ["908/2024"])

    def test_ambiguous_number_without_year_is_not_guessed(self):
        found = places("", "sobre o processo 10")
        self.assertEqual(p.cited(found, {"10/2023", "10/2024"}, "2025-01-01")[0], [])
        self.assertEqual(p.cited(found, {"10/2018"}, "2025-01-01")[0], [])
        self.assertEqual(p.cited(found, {"10/2023", "10/2026"}, "2025-01-01")[0], ["10/2023"])


if __name__ == "__main__":
    unittest.main()
