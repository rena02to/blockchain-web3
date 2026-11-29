"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ChangeEvent, type FormEvent } from "react";
import { Button, MenuItem, TextField } from "@mui/material";
import AddPhotoAlternateOutlined from "@mui/icons-material/AddPhotoAlternateOutlined";
import { categories, conditions, parseEth, isAvailable, type Category, type Condition, type Listing } from "./data";
import { saveListing, useMarket } from "./store";
import { ActionError, EmptyState, errorMessage, Loading, PageHeading, ProductPhoto, SignInPrompt } from "./ui";

function ListingFields({ listing, city }: { listing?: Listing; city: string }) {
  const router = useRouter();
  const [upload, setUpload] = useState(listing?.upload);
  const [loadingPhoto, setLoadingPhoto] = useState(false);
  const [error, setError] = useState("");

  async function selectPhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 800_000) {
      setError("Escolha uma foto JPEG, PNG ou WebP de até 800 KB.");
      return;
    }

    setLoadingPhoto(true);
    setError("");
    try {
      const reader = new FileReader();
      const result = await new Promise<string>((resolve, reject) => {
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error("Não foi possível ler a foto."));
        reader.readAsDataURL(file);
      });
      setUpload(result);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setLoadingPhoto(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const fields = new FormData(event.currentTarget);
    const price = parseEth(String(fields.get("price")));
    if (!price) {
      setError("Informe um valor maior que zero com até seis casas decimais.");
      return;
    }
    try {
      const id = saveListing({
        title: String(fields.get("title")).trim(),
        description: String(fields.get("description")).trim(),
        category: String(fields.get("category")) as Category,
        condition: String(fields.get("condition")) as Condition,
        city: String(fields.get("city")).trim(),
        price, upload, photo: listing?.photo,
      }, listing?.id);
      router.push("/produtos/" + id);
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }

  const preview = listing ?? { id: "", sellerId: "", title: "Prévia do anúncio", category: "Eletrônicos", city, condition: "Usado", description: "", price: 0 } as const;
  return <form className="surface listing-form form-stack" onSubmit={submit}>
    <div className="photo-field">
      <ProductPhoto listing={{ ...preview, upload }} />
      <div>
        <h2>Foto do item</h2>
        <p>Opcional. JPEG, PNG ou WebP de até 800 KB.</p>
        <div className="action-row">
          <Button component="label" role={undefined} tabIndex={-1} variant="outlined" startIcon={<AddPhotoAlternateOutlined />}>
            {loadingPhoto ? "Carregando foto..." : "Selecionar foto"}
            <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={selectPhoto} />
          </Button>
          {upload && <Button onClick={() => setUpload(undefined)} disabled={loadingPhoto}>Remover foto</Button>}
        </div>
      </div>
    </div>
    <TextField label="Título" name="title" defaultValue={listing?.title} required slotProps={{ htmlInput: { minLength: 3, maxLength: 90 } }} />
    <div className="form-columns">
      <TextField select label="Categoria" name="category" defaultValue={listing?.category ?? categories[0]}>
        {categories.map((category) => <MenuItem value={category} key={category}>{category}</MenuItem>)}
      </TextField>
      <TextField select label="Condição" name="condition" defaultValue={listing?.condition ?? conditions[0]}>
        {conditions.map((condition) => <MenuItem value={condition} key={condition}>{condition}</MenuItem>)}
      </TextField>
      <TextField label="Preço em ETH" name="price" defaultValue={listing && listing.price / 1_000_000} required placeholder="0,085"
        slotProps={{ htmlInput: { inputMode: "decimal", maxLength: 12 } }} />
      <TextField label="Cidade" name="city" defaultValue={listing?.city ?? city} required slotProps={{ htmlInput: { minLength: 3, maxLength: 80 } }} />
    </div>
    <TextField label="Descrição" name="description" multiline minRows={4} defaultValue={listing?.description}
      required slotProps={{ htmlInput: { minLength: 10, maxLength: 1200 } }} />
    <ActionError message={error} />
    <div className="action-row form-actions">
      <Button component={Link} href={listing ? "/produtos/" + listing.id : "/"}>Cancelar</Button>
      <Button type="submit" variant="contained" disabled={loadingPhoto}>{listing ? "Salvar alterações" : "Publicar anúncio"}</Button>
    </div>
  </form>;
}

export function ListingForm({ id }: { id?: string }) {
  const { market, person, ready } = useMarket();
  const title = id ? "Editar anúncio" : "Anunciar um item";
  if (!ready) return <Loading />;
  if (!person) return <SignInPrompt title={title} description="Entre ou crie uma conta para publicar um anúncio." next={id ? "/anunciar/" + id : "/anunciar"} />;
  const listing = market.listings.find((item) => item.id === id);
  if (id && (!listing || listing.sellerId !== person.id || !isAvailable(id, market.orders))) {
    return <section className="container interior">
      <PageHeading title={title} />
      <EmptyState title="Este anúncio não pode ser editado" text="Você pode editar apenas seus anúncios disponíveis.">
        <Button component={Link} href="/conta" variant="contained">Ver meus anúncios</Button>
      </EmptyState>
    </section>;
  }
  return <section className="container interior form-page">
    <PageHeading title={title} description="Descreva o item, informe onde ele está e quanto você quer receber em ETH de demonstração." />
    <ListingFields key={listing?.id ?? person.id} listing={listing} city={person.city} />
  </section>;
}
