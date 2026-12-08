"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Pencil } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { renomearProcesso } from "@/lib/actions/processos";

export function RenomearProcessoDialog({
  processoId,
  objeto,
}: {
  processoId: string;
  objeto: string;
}) {
  const [aberto, setAberto] = useState(false);
  const [nome, setNome] = useState(objeto);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function salvar() {
    startTransition(async () => {
      const res = await renomearProcesso({ processoId, objeto: nome });
      if (res.error) {
        toast.error(res.error);
        return;
      }
      toast.success("Nome atualizado.");
      setAberto(false);
      router.refresh();
    });
  }

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        onClick={() => {
          setNome(objeto);
          setAberto(true);
        }}
      >
        <Pencil className="size-4" aria-hidden />
        Editar nome
      </Button>
      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Editar nome do processo</DialogTitle>
            <DialogDescription>
              Se o arquivo da planilha tiver uma descrição no nome, ela volta a valer na próxima
              sincronização.
            </DialogDescription>
          </DialogHeader>
          <Input
            value={nome}
            maxLength={240}
            onChange={(e) => setNome(e.target.value)}
            disabled={pending}
            aria-label="Nome do processo"
          />
          <DialogFooter>
            <Button onClick={salvar} disabled={pending}>
              {pending ? "Salvando…" : "Salvar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
