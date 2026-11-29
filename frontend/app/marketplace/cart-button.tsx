"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@mui/material";
import AddShoppingCartOutlined from "@mui/icons-material/AddShoppingCartOutlined";
import { addToCart } from "./store";
import { ActionError, errorMessage } from "./ui";

export function CartButton({ id, inCart, compact = false }: { id: string; inCart: boolean; compact?: boolean }) {
  const router = useRouter();
  const [error, setError] = useState("");

  function handleClick() {
    if (inCart) {
      router.push("/carrinho");
      return;
    }
    try {
      addToCart(id);
      setError("");
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }

  return <>
    <Button variant="outlined" size={compact ? "small" : "medium"} fullWidth onClick={handleClick}
      startIcon={compact || inCart ? undefined : <AddShoppingCartOutlined />}>
      {inCart ? "Ver carrinho" : "Adicionar ao carrinho"}
    </Button>
    <ActionError message={error} />
  </>;
}
