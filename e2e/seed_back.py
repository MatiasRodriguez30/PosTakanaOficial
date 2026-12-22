"""Siembra la base SQLite temporal y aislada para las pruebas E2E de Takana POS."""
import os
import sys

# Asegura que el directorio actual (copia temporal del backend) esté primero en sys.path
sys.path.insert(0, os.getcwd())

from database import Base, engine, SessionLocal  # noqa: E402
import auth  # noqa: E402
import migraciones  # noqa: E402
import models  # noqa: E402

PASSWORD_E2E = "takana-e2e-2026"


def sembrar():
    Base.metadata.create_all(bind=engine)
    migraciones.migrar(engine)

    db = SessionLocal()
    try:
        pw_hash = auth.get_password_hash(PASSWORD_E2E)

        # Usuarios de los 3 roles
        usuarios = [
            models.Usuario(username="e2e-admin", password_hash=pw_hash, rol="admin"),
            models.Usuario(username="e2e-vendedor", password_hash=pw_hash, rol="vendedor"),
            models.Usuario(username="e2e-invitado", password_hash=pw_hash, rol="invitado"),
        ]
        db.add_all(usuarios)

        # Medios de pago
        if db.query(models.MedioPago).count() == 0:
            db.add_all([
                models.MedioPago(nombreMedioPago="Efectivo", is_default=True, esEfectivo=True),
                models.MedioPago(nombreMedioPago="Tarjeta de Débito/Crédito", is_default=False, esEfectivo=False),
                models.MedioPago(nombreMedioPago="Transferencia Bancaria", is_default=False, esEfectivo=False),
            ])

        # Categorías
        cat_perro = models.Categoria(nombreCategoria="Perro")
        cat_gato = models.Categoria(nombreCategoria="Gato")
        cat_higiene = models.Categoria(nombreCategoria="Higiene")
        db.add_all([cat_perro, cat_gato, cat_higiene])

        # Tipos de presentación
        tp_1kg = models.TipoPresentacion(nombreTipoPresentacion="1Kg", requiereCodigoInterno=True)
        tp_10kg = models.TipoPresentacion(nombreTipoPresentacion="10kg", requiereCodigoInterno=False)
        tp_15kg = models.TipoPresentacion(nombreTipoPresentacion="15kg", requiereCodigoInterno=False)
        tp_unidad = models.TipoPresentacion(nombreTipoPresentacion="Unidad", requiereCodigoInterno=False)
        db.add_all([tp_1kg, tp_10kg, tp_15kg, tp_unidad])
        db.flush()

        # Productos con presentaciones y códigos de barras
        p_dogui = models.Producto(nombre="Dogui Adulto")
        p_sabro = models.Producto(nombre="Sabrosito Gatito")
        p_piedras = models.Producto(nombre="Piedritas Sanitarias")
        db.add_all([p_dogui, p_sabro, p_piedras])
        db.flush()

        db.add_all([
            models.ProductoCategoria(idProducto=p_dogui.id, codCategoria=cat_perro.codCategoria),
            models.ProductoCategoria(idProducto=p_sabro.id, codCategoria=cat_gato.codCategoria),
            models.ProductoCategoria(idProducto=p_piedras.id, codCategoria=cat_higiene.codCategoria),
        ])

        db.add_all([
            models.ProductoTipoPresentacion(
                idProducto=p_dogui.id,
                codTipoPresentacion=tp_1kg.codTipoPresentacion,
                precio=2000.0,
                sku="7790001000015",
            ),
            models.ProductoTipoPresentacion(
                idProducto=p_dogui.id,
                codTipoPresentacion=tp_15kg.codTipoPresentacion,
                precio=24000.0,
                sku="7790001000152",
            ),
            models.ProductoTipoPresentacion(
                idProducto=p_sabro.id,
                codTipoPresentacion=tp_1kg.codTipoPresentacion,
                precio=1500.0,
                sku="7790002000012",
            ),
            models.ProductoTipoPresentacion(
                idProducto=p_sabro.id,
                codTipoPresentacion=tp_10kg.codTipoPresentacion,
                precio=13000.0,
                sku=None,
            ),
            models.ProductoTipoPresentacion(
                idProducto=p_piedras.id,
                codTipoPresentacion=tp_unidad.codTipoPresentacion,
                precio=3200.0,
                sku="7790003000019",
            ),
        ])

        # Los módulos ya traen sus valores de fábrica en modulos.py:
        # clientes, ticket, descuentos, anulaciones = True; stock, costos, caja, proveedores = False
        db.commit()
        print("Base E2E sembrada con éxito.")
    finally:
        db.close()


if __name__ == "__main__":
    sembrar()
