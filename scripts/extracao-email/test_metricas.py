"""Testes das métricas por processo, com mensagens fictícias."""

import unittest

import metricas

OWN = metricas.CAIXA
SUPPLIER = "vendas@fornecedor.test"


def msg(**changes):
    base = {
        "id": 1, "gmail_msg_id": "a1", "thread": "t1", "message_id": "", "in_reply_to": "",
        "date": "2026-03-02T12:00:00+00:00", "subject": "", "from": OWN, "recipients": [SUPPLIER],
        "labels": [], "pdfs": 0, "attachments": 0, "body_process": [], "auto": "",
        "recusaFrase": False, "provavelRecusa": False, "provavelOrcamento": False, "provavelDuvida": False,
        "assuntoAutomatico": False, "remetenteDevolucao": False, "trecho": "", "devolvidos": [],
    }
    base.update(changes)
    return base


class ProcessNumberTest(unittest.TestCase):
    def test_formats_found_in_the_mailbox(self):
        cases = {
            "Solicitação de Orçamento Proc. 0182/2021 - cadeiras": ("182/2021",),
            "RES: Processo nº. 1.418/2025": ("1418/2025",),
            "Processo: 494/2022 - Solicitação": ("494/2022",),
            "COTAÇÃO_1602_2018 - PRESTAÇÃO": ("1602/2018",),
            "Cotação_2_1215_2018 - manutenção": ("1215/2018",),
            "Solicitação de Orçamento Proc. 382 - água": ("382/?",),
            "Reunião 12/2025": (),
        }
        for subject, expected in cases.items():
            self.assertEqual(tuple(metricas.processes_in_subject(subject)), expected, subject)

    def test_labels(self):
        self.assertEqual(metricas.processes_in_labels(["Processos/494-2022", "REMESSAS"]), ["494/2022"])
        self.assertEqual(metricas.processes_in_labels(["Processos/0236/2025"]), ["236/2025"])

    def test_assignment_by_subject_label_thread_and_reply(self):
        messages = [
            msg(id=1, subject="Solicitação de Orçamento Proc. 10/2026", message_id="<m1>"),
            msg(id=2, subject="Re: pergunta", **{"from": SUPPLIER}),
            msg(id=3, thread="t2", subject="sem numero", in_reply_to="<m1>"),
            msg(id=4, thread="t3", subject="sem numero", labels=["Processos/77-2025"]),
            msg(id=5, thread="t4", subject="Proc. 10"),
            msg(id=6, thread="t5", subject="oi", body_process=["12/2026"]),
            msg(id=7, thread="t6", subject="oi"),
        ]
        metricas.assign_processes(messages)
        self.assertEqual(
            [(m["processo"], m["origem_processo"]) for m in messages],
            [
                ("10/2026", "assunto"), ("10/2026", "conversa"), ("10/2026", "resposta"),
                ("77/2025", "etiqueta"), ("10/2026", "assunto"), ("12/2026", "texto"), ("", ""),
            ],
        )


class ClassificationTest(unittest.TestCase):
    def kinds(self, *messages):
        messages = list(messages)
        metricas.assign_processes(messages)
        metricas.classify(messages)
        return [m["tipo"] for m in messages]

    def test_request_and_each_kind_of_supplier_reply(self):
        reply = dict(**{"from": SUPPLIER}, subject="Re: Solicitação de Orçamento Proc. 10/2026")
        self.assertEqual(
            self.kinds(
                msg(subject="Solicitação de Orçamento Proc. 10/2026"),
                msg(subject="Fwd: Solicitação de Orçamento Proc. 10/2026"),
                msg(**reply, pdfs=1, provavelOrcamento=True),
                msg(**reply, pdfs=1),
                msg(**reply, recusaFrase=True),
                msg(**reply, provavelDuvida=True),
                msg(**reply),
            ),
            [
                "pedido de orçamento", "pedido reencaminhado", "orçamento recebido",
                "provável orçamento", "recusa", "dúvida", "outra resposta",
            ],
        )

    def test_technical_messages_internal_and_unrelated(self):
        self.assertEqual(
            self.kinds(
                msg(**{"from": "mailer-daemon@googlemail.com"}, subject="Delivery Status Notification (Failure)", remetenteDevolucao=True),
                msg(**{"from": "mailer-daemon@googlemail.com"}, subject="Delivery Status Notification (Delay)", remetenteDevolucao=True),
                msg(**{"from": SUPPLIER}, subject="Lida: Solicitação de Orçamento"),
                msg(**{"from": SUPPLIER}, subject="Resposta automática: ausente", assuntoAutomatico=True),
                msg(**{"from": "dti@camarasantos.sp.gov.br"}, subject="aviso"),
                msg(**{"from": "news@loja.test"}, thread="t9", subject="Promoção de orçamento", pdfs=1),
            ),
            [
                "devolução (falha)", "devolução (atraso)", "confirmação de leitura", "resposta automática",
                "interno recebido", "externo fora de cotação",
            ],
        )


class AutomaticAcknowledgementTest(unittest.TestCase):
    def test_ticket_and_received_notices_are_not_supplier_replies(self):
        reply = {"from": SUPPLIER}
        messages = [
            msg(subject="Solicitação de Orçamento Proc. 10/2026"),
            msg(**reply, subject="Re: x", pdfs=1, trecho="Sua mensagem foi recebida e será encaminhada ao gerente"),
            msg(**reply, subject="Novo ticket: cotação", trecho="Olá"),
            msg(**reply, subject="Re: x", trecho="## - Não escreva abaixo dessa linha - ## Recebemos a sua solicitação"),
            msg(**reply, subject="Re: x", trecho="Recebemos sua solicitação e segue orçamento", provavelOrcamento=True),
        ]
        metricas.assign_processes(messages)
        metricas.classify(messages)
        self.assertEqual(
            [m["tipo"] for m in messages[1:]],
            ["resposta automática", "resposta automática", "resposta automática", "provável orçamento"],
        )


class ProcessSummaryTest(unittest.TestCase):
    def test_counts_suppliers_and_response_time(self):
        other = "contato@outro.test"
        messages = [
            msg(subject="Solicitação de Orçamento Proc. 10/2026", recipients=[SUPPLIER, other]),
            msg(**{"from": SUPPLIER}, date="2026-03-04T12:00:00+00:00", subject="Re: x", provavelDuvida=True),
            msg(**{"from": SUPPLIER}, date="2026-03-07T12:00:00+00:00", subject="Re: x", pdfs=1),
        ]
        metricas.assign_processes(messages)
        metricas.classify(messages)
        row = metricas.summarize_processes(messages)[0]
        self.assertEqual(row["processo"], "10/2026")
        self.assertEqual(
            (row["emails"], row["enviados"], row["recebidos"], row["pedidos"], row["fornecedores_consultados"],
             row["fornecedores_responderam"], row["orcamentos"], row["duvidas"]),
            (3, 1, 2, 1, 2, 1, 1, 1),
        )
        self.assertEqual((row["dias_ate_1a_resposta"], row["dias_ate_1o_orcamento"]), (2.0, 5.0))


if __name__ == "__main__":
    unittest.main()
